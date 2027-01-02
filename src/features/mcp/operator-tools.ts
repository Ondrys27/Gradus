import { z } from "zod";
import { TRACKED_CHANNEL_KEYS, LINK_TARGETS } from "@/features/marketing/attribution/links";
import { levelAllows, type McpLevel } from "./levels";
import type { McpToolInfo } from "./tools";

/**
 * Tools for the operator of Gradus (34.3): the owner and the administrators
 * of the app, never an ordinary user. They read the operator's numbers (the
 * waitlist, new accounts, tracked links), not the data of the user's
 * company, so they are offered only when the server finds the connected
 * account holds the owner or admin role (checked on every request), and
 * they return counts, never an e-mail. Pure: the route runs them
 * (server/operator.ts).
 */

export const OPERATOR_TOOLS = [
  "waitlist_stats",
  "signup_stats",
  "link_stats",
  "mcp_adoption_stats",
  "create_tracked_link",
] as const;
export type OperatorTool = (typeof OPERATOR_TOOLS)[number];

export function isOperatorTool(name: string): name is OperatorTool {
  return (OPERATOR_TOOLS as readonly string[]).includes(name);
}

/** Days are calendar days in Europe/Prague, like the administration's. */
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("A day YYYY-MM-DD (Europe/Prague).");

const period = {
  from: isoDay.optional().describe("First day, YYYY-MM-DD; default 30 days ago."),
  to: isoDay.optional().describe("Last day, YYYY-MM-DD; default today."),
  includeTests: z
    .boolean()
    .optional()
    .describe("Count the internal and test accounts (@gradus.local) too; default false."),
};

export const STATS_GROUPS = ["day", "source", "campaign", "content", "link"] as const;

export const statsInput = z.object({
  ...period,
  groupBy: z
    .enum(STATS_GROUPS)
    .optional()
    .describe("day | source (the normalized channel) | campaign | content | link (tracked link code); default source."),
});

export const linkStatsInput = z.object(period);

export const mcpAdoptionInput = z.object(period);

export const createLinkInput = z.object({
  channel: z.enum(TRACKED_CHANNEL_KEYS).describe("Where the link will be posted."),
  campaign: z
    .string()
    .min(1)
    .max(80)
    .describe('The campaign, e.g. "launch-december" (stored lower case with dashes).'),
  content: z
    .string()
    .max(80)
    .optional()
    .describe('Which post or video, e.g. "video-boss-employee"; optional.'),
  page: z.enum(LINK_TARGETS).optional().describe("home | pricing | register; default home."),
  language: z.enum(["cs", "en"]).optional().describe("The website's language; default cs."),
});

const INFO: Record<OperatorTool, { description: string; input: z.ZodType; write: boolean }> = {
  waitlist_stats: {
    description:
      'Gradus operator only (owner and administrators of the Gradus app; data of the operator, not of a company). How many people joined the waitlist in a period, grouped by day, source, campaign, content or tracked link: joined, confirmed their e-mail, have an account by now; plus the clicks of tracked links with the same key. Counts only, never e-mails. Example: waitlist_stats {"from": "2026-12-01", "to": "2026-12-07", "groupBy": "source"}.',
    input: statsInput,
    write: false,
  },
  signup_stats: {
    description:
      'Gradus operator only. New Gradus accounts in a period by where they first came from, grouped by day, source, campaign, content or tracked link: accounts and how many of them pay (a paid payment). Internal and test accounts are left out unless includeTests. Counts only. Example: signup_stats {"groupBy": "campaign"}.',
    input: statsInput,
    write: false,
  },
  link_stats: {
    description:
      "Gradus operator only. Every tracked marketing link (short link /x/<code> with UTM) with its clicks, waitlist entries, new accounts and paying accounts in a period, newest first, with the conversion of each step. Counts only. Example: link_stats {}.",
    input: linkStatsInput,
    write: false,
  },
  mcp_adoption_stats: {
    description:
      'Gradus operator only. How many people have their AI connected to Gradus (MCP): of the accounts active in the last 30 days the share with a live connection and the share whose AI called a tool in those 30 days (now and by weeks), connections by AI (Claude, ChatGPT, …) and by level of access, the window "Connect Gradus with your AI" (shown, AI picked, connected, and where people drop per AI and step) in the period, and the average cost of the built-in Grady per active account with and without a connection with an estimated saving (a comparison of two groups, not a proof). Internal and test accounts are left out unless includeTests. Counts only, never a name or what an AI did. Example: mcp_adoption_stats {"from": "2026-12-01", "to": "2026-12-31"}.',
    input: mcpAdoptionInput,
    write: false,
  },
  create_tracked_link: {
    description:
      'Gradus operator only. Make a tracked marketing link for a channel, campaign and content: returns the full link with UTM parameters, the short link that counts clicks and the code; the same channel, campaign, content and page give back the existing link. Example: create_tracked_link {"channel": "instagram", "campaign": "launch", "content": "video-boss-employee"}.',
    input: createLinkInput,
    write: true,
  },
};

function schemaOf(input: z.ZodType): McpToolInfo["inputSchema"] {
  const schema = z.toJSONSchema(input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete schema.$schema;
  return { ...schema, type: "object" };
}

export function operatorToolInput(name: OperatorTool): z.ZodType {
  return INFO[name].input;
}

/** Whether the connection's level allows the tool (making a link wants write). */
export function operatorToolAllowed(name: OperatorTool, level: McpLevel): boolean {
  return !INFO[name].write || levelAllows(level, "write");
}

/** tools/list entries for an operator at this level, after the catalog's. */
export function operatorTools(level: McpLevel): McpToolInfo[] {
  return OPERATOR_TOOLS.filter((name) => operatorToolAllowed(name, level)).map((name) => {
    const title = name
      .split("_")
      .join(" ")
      .replace(/^./, (char) => char.toUpperCase());
    return {
      name,
      title,
      description: INFO[name].description,
      inputSchema: schemaOf(INFO[name].input),
      annotations: {
        title,
        readOnlyHint: !INFO[name].write,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    };
  });
}

/** The period of a call: the given days or the last 30, never in the future, at most 400 days. */
export function operatorPeriod(
  input: { from?: string; to?: string },
  today: string,
): { from: string; to: string } | null {
  const shift = (day: string, days: number) => {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const valid = (day: string) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
  let to = input.to ?? today;
  if (!valid(to)) return null;
  if (to > today) to = today;
  const from = input.from ?? shift(to, -29);
  if (!valid(from) || from > to) return null;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > 400) return null;
  return { from, to };
}

/**
 * A group's key as the connector returns it. Campaign and content come from
 * the address a visitor opened (?utm_campaign=…), so anybody can put an
 * e-mail address there; the operator's numbers never carry one.
 */
export const HIDDEN_KEY = "(hidden)";
export function operatorKey(key: string | null): string | null {
  return key !== null && key.includes("@") ? HIDDEN_KEY : key;
}

/** Share of a step, rounded to a tenth of a percent; null without anything before it. */
export function rate(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}
