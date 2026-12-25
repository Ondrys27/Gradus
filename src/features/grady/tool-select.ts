/**
 * The tools one chat message gets (step 31.1). The whole catalog is about
 * 38,000 tokens (87 tools) and went into every call, also into "ahoj"; it
 * was most of what a message cost (docs/ai-naklady-chat.md). Now a message
 * gets the two tools that find anything (search_records, get_record) and the
 * groups of what it is about: the words of the message and of the two user
 * messages before it (as the context, chat-context.ts), the section the user
 * has open and the tools Grady used in the last answers. When none of that
 * names anything, the read tools of the main sections go along, so "what is
 * on today?" can still be looked up.
 *
 * Nothing is lost: the model gets `more_tools` with the groups it does not
 * have yet (only the ones the account may use) and loads them for the next
 * round when the message needs them after all. Pure and deterministic: the
 * same message gives the same list in the catalog's order, so the cached
 * prefix of the call (tools + persona) stays the same between messages.
 */
import { namedTopics, normalize, hasWord, type ChatTopic } from "./chat-context";
import type { AnyTool } from "./tools/types";

export const TOOL_GROUPS = [
  "milestones",
  "tasks",
  "pipeline",
  "price_lists",
  "contacts",
  "calendar",
  "scheduler",
  "finance",
  "invoices",
  "notes",
  "company",
  "chat",
  "dashboard",
  "settings",
] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

/** Always offered: finding a record by name and reading it. */
export const CORE_TOOLS: ReadonlySet<string> = new Set(["search_records", "get_record"]);

/** Offered when the message names nothing in particular: the lists of the main sections. */
export const OVERVIEW_TOOLS: ReadonlySet<string> = new Set([
  "list_milestones",
  "list_milestone_tasks",
  "list_crm_tasks",
  "list_deals",
  "list_events",
  "list_overdue_invoices",
]);

/** The pseudo-tool that loads more groups for the next round (handled by the tools loop). */
export const MORE_TOOLS = "more_tools";

/** The group of a tool, from the section of the permission catalog it needs. */
export function groupOf(tool: Pick<AnyTool, "section">): ToolGroup {
  switch (tool.section) {
    case "cold_calling":
      return "contacts";
    case "milestones":
    case "tasks":
    case "pipeline":
    case "price_lists":
    case "contacts":
    case "calendar":
    case "scheduler":
    case "finance":
    case "invoices":
    case "notes":
    case "company":
    case "chat":
    case "settings":
      return tool.section;
    default:
      return "dashboard";
  }
}

const GROUPS_OF_TOPIC: Record<ChatTopic, readonly ToolGroup[]> = {
  milestones: ["milestones"],
  tasks: ["tasks", "milestones"],
  pipeline: ["pipeline", "tasks"],
  contacts: ["contacts"],
  calendar: ["calendar"],
  calling: ["contacts", "calendar"],
  finance: ["finance"],
  invoices: ["invoices"],
  scheduler: ["scheduler", "calendar"],
  rewards: ["company"],
  plans: [],
};

/** Words of the groups the context's topics do not cover (stems without diacritics). */
const GROUP_WORDS: Partial<Record<ToolGroup, readonly string[]>> = {
  price_lists: ["cenik", "price list", "pricelist", "price-list", "nabidk", "offer", "quote"],
  pipeline: ["nabidk", "offer", "quote"],
  notes: ["poznam", "zapis si", "zapis do", "note", "mapu", "mind map", "myslenkov"],
  company: ["pracovnik", "kolega", "kolegyn", "tym", "team", "worker", "skupin", "group", "prav", "permission"],
  chat: ["zprav", "napis kolegovi", "napis mu", "napis ji", "message", "chat"],
  dashboard: ["widget", "nastenk", "dashboard", "kos", "trash", "obnov", "restore", "smazan"],
  settings: ["nastaven", "settings", "tema", "theme", "jazyk", "language", "frekvenc", "tiche hodiny", "quiet hours"],
};

/** The section the user has open (pathname of the app) and the groups it means. */
const PAGE_GROUPS: readonly (readonly [string, readonly ToolGroup[]])[] = [
  ["/app/milniky", ["milestones"]],
  ["/app/ukoly-crm", ["tasks"]],
  ["/app/ukoly", ["tasks"]],
  ["/app/pipeline", ["pipeline", "tasks"]],
  ["/app/kontakty", ["contacts"]],
  ["/app/cold-calling", ["contacts", "calendar"]],
  ["/app/kalendar", ["calendar"]],
  ["/app/planovac", ["scheduler"]],
  ["/app/finance", ["finance", "invoices"]],
  ["/app/poznamky", ["notes"]],
  ["/app/firma", ["company"]],
  ["/app/odmeny", ["company"]],
  ["/app/zpravy", ["chat"]],
  ["/app/nastaveni", ["settings"]],
];

export function pageGroups(page: string | null | undefined): ToolGroup[] {
  if (!page) return [];
  const path = page.split(/[?#]/)[0];
  const hit = PAGE_GROUPS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return hit ? [...hit[1]] : [];
}

export type ToolPickInput = {
  /** The latest message first, then the two user messages before it. */
  messages: readonly string[];
  /** The pathname the user has open, when the panel sent it. */
  page?: string | null;
  /** Tools Grady used in the last answers of this conversation. */
  usedTools?: readonly string[];
  /** The catalog, to know the group of a used tool. */
  catalog?: readonly AnyTool[];
};

/** The groups a message needs; empty = nothing named (the overview set goes along). */
export function pickToolGroups(input: ToolPickInput): Set<ToolGroup> {
  const groups = new Set<ToolGroup>();
  for (const topic of namedTopics(input.messages)) {
    for (const group of GROUPS_OF_TOPIC[topic]) groups.add(group);
  }
  const texts = input.messages.map(normalize).filter((text) => text.trim());
  for (const group of TOOL_GROUPS) {
    const words = GROUP_WORDS[group];
    if (words && texts.some((text) => words.some((stem) => hasWord(text, stem)))) groups.add(group);
  }
  for (const group of pageGroups(input.page)) groups.add(group);
  if (input.usedTools?.length && input.catalog) {
    const byName = new Map(input.catalog.map((tool) => [tool.name, tool]));
    for (const name of input.usedTools) {
      const tool = byName.get(name);
      if (tool) groups.add(groupOf(tool));
    }
  }
  return groups;
}

/**
 * The tools of the message out of those the account may use, in the
 * catalog's order: the core, the groups' tools, and the overview's lists
 * when no group was named.
 */
export function selectTools<T extends AnyTool>(tools: readonly T[], groups: ReadonlySet<ToolGroup>): T[] {
  return tools.filter(
    (tool) =>
      CORE_TOOLS.has(tool.name) ||
      groups.has(groupOf(tool)) ||
      (groups.size === 0 && OVERVIEW_TOOLS.has(tool.name)),
  );
}

/** The groups the account may use that the message did not get: what `more_tools` offers. */
export function missingGroups(
  allowed: readonly AnyTool[],
  offered: readonly AnyTool[],
): ToolGroup[] {
  const have = new Set(offered.map((tool) => tool.name));
  const missing = new Set<ToolGroup>();
  for (const tool of allowed) if (!have.has(tool.name)) missing.add(groupOf(tool));
  return TOOL_GROUPS.filter((group) => missing.has(group));
}

/** What each group does, for the model (English, short). */
const GROUP_HINTS: Record<ToolGroup, string> = {
  milestones: "milestones and their tasks",
  tasks: "sales tasks (with due dates, of deals and contacts), people to assign",
  pipeline: "deals: create, change, stages, people, history; price offers of deals",
  contacts: "contacts, contact tables, cold calling, booking meetings",
  calendar: "calendar events, availability",
  scheduler: "the meeting scheduler: bookings, event types, blocked days",
  finance: "transactions, recurring payments, the month's cash plan",
  invoices: "invoices: drafts, issuing, sending, paid, cancelling",
  price_lists: "price lists: the items a business sells with units and prices",
  notes: "notes and mind maps",
  company: "workers, groups, permissions, rewards",
  chat: "messages to colleagues",
  dashboard: "dashboard widgets, the trash",
  settings: "the user's settings",
};

/** The pseudo-tool as the Messages API takes it, offering only the missing groups. */
export function moreToolsTool(missing: readonly ToolGroup[]) {
  return {
    name: MORE_TOOLS,
    description: `Loads more tools for the next step when the ones you have do not cover what the user asks. Groups: ${missing
      .map((group) => `${group} (${GROUP_HINTS[group]})`)
      .join("; ")}. Ask only for what you need.`,
    input_schema: {
      type: "object" as const,
      properties: {
        groups: {
          type: "array",
          items: { type: "string", enum: [...missing] },
          minItems: 1,
          maxItems: 4,
        },
      },
      required: ["groups"],
      additionalProperties: false,
    },
  };
}

/** The groups a `more_tools` call asked for, only known ones. */
export function requestedGroups(input: unknown): ToolGroup[] {
  const groups = (input as { groups?: unknown } | null)?.groups;
  if (!Array.isArray(groups)) return [];
  return TOOL_GROUPS.filter((group) => groups.includes(group));
}
