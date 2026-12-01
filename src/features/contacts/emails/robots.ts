/**
 * robots.txt as RFC 9309 reads it, for the e-mail lookup (31.3). The group of
 * our own agent (GradusBot) wins over "*"; inside a group the longest
 * matching rule decides and Allow wins a tie; `*` matches anything and a
 * final `$` ends the path. Crawl-delay is honoured up to a cap.
 */

/** The product token of the User-Agent; robots.txt groups name it. */
export const ROBOTS_AGENT = "gradusbot";
/** Longest wait between two requests to one host that a Crawl-delay may ask for. */
export const MAX_CRAWL_DELAY_MS = 5_000;
const MAX_RULES = 500;

type Rule = { allow: boolean; pattern: string };
export type RobotsRules = { rules: Rule[]; crawlDelayMs: number | null };

/** Everything allowed (no robots.txt, or a 4xx answer). */
export const ALLOW_ALL: RobotsRules = { rules: [], crawlDelayMs: null };
/** Nothing allowed (robots.txt not reachable: a 5xx answer, a timeout). */
export const DISALLOW_ALL: RobotsRules = {
  rules: [{ allow: false, pattern: "/" }],
  crawlDelayMs: null,
};

type Group = { agents: string[]; rules: Rule[]; crawlDelayMs: number | null };

/** The rules for our agent: its own group if any, else "*", else everything allowed. */
export function parseRobots(text: string, agent: string = ROBOTS_AGENT): RobotsRules {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelayMs: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if ((field === "allow" || field === "disallow") && current.rules.length < MAX_RULES) {
      // An empty Disallow allows everything: no rule.
      if (value) current.rules.push({ allow: field === "allow", pattern: value });
    } else if (field === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) {
        current.crawlDelayMs = Math.min(Math.round(seconds * 1000), MAX_CRAWL_DELAY_MS);
      }
    }
  }
  const token = agent.toLowerCase();
  const own = groups.filter((group) =>
    group.agents.some((name) => name !== "*" && (token.startsWith(name) || name.startsWith(token))),
  );
  const chosen = own.length ? own : groups.filter((group) => group.agents.includes("*"));
  if (!chosen.length) return ALLOW_ALL;
  return {
    rules: chosen.flatMap((group) => group.rules),
    crawlDelayMs: chosen.reduce<number | null>(
      (most, group) =>
        group.crawlDelayMs === null ? most : Math.max(most ?? 0, group.crawlDelayMs),
      null,
    ),
  };
}

function patternRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

function normalizedPath(path: string): string {
  // Compare in one encoding: percent-escapes in upper case, other characters encoded.
  let value = path || "/";
  try {
    value = encodeURI(decodeURI(value));
  } catch {
    /* kept */
  }
  return value.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase());
}

/** Whether the path (with its query) may be fetched. */
export function robotsAllows(robots: RobotsRules, pathWithQuery: string): boolean {
  const path = normalizedPath(pathWithQuery);
  let best: Rule | null = null;
  let bestLength = -1;
  for (const rule of robots.rules) {
    const pattern = normalizedPath(rule.pattern);
    if (!patternRegex(pattern).test(path)) continue;
    const length = pattern.length;
    if (length > bestLength || (length === bestLength && rule.allow && best && !best.allow)) {
      best = rule;
      bestLength = length;
    }
  }
  return best ? best.allow : true;
}
