/**
 * Where does `auth.uid()` stand for the owner of a space, and where for the
 * person acting? (37.1, path B of docs/vic-firem.md.) 37.2 and 37.3 replace
 * the owner meaning with owned_spaces() / is_space_owner() and must leave
 * the actor alone (actor_id, created_by, completed_by, sender, the account
 * of a membership…).
 *
 * Every occurrence of auth.uid() (and of a variable a function fills with it)
 * is classified from its surroundings:
 * - space:   compared with or used as the space (user_id of a company table,
 *            owner_id, space_id, the own space in a list of spaces),
 * - actor:   the person (actor_id, created_by, the account of a membership or
 *            a worker record, a role check…),
 * - session: only "is anybody signed in" (is null / is not null),
 * - review:  the surroundings do not say; a person reads it.
 *
 * Pure text rules over pg_policies and pg_proc, no database: the schema facts
 * come in as SchemaFacts.
 */

export type UidRole = "space" | "actor" | "session" | "review";

export type Occurrence = { role: UidRole; what: string };

export type SchemaFacts = {
  /** Columns of a public table, undefined when there is no such table. */
  columns: (table: string) => string[] | undefined;
  /** The name of a function's parameter at a position (0-based), if known. */
  paramName: (fn: string, index: number) => string | undefined;
};

/** The person who acts or is acted for, never the space. */
export const ACTOR_COLUMNS = new Set([
  "actor_id",
  "created_by",
  "completed_by",
  "updated_by",
  "resolved_by",
  "edited_by",
  "approved_by",
  "accepted_by",
  "reviewed_by",
  "revoked_by",
  "decided_by",
  "uploaded_by",
  "invited_by",
  "author_id",
  "sender",
  "sender_id",
  "sender_user_id",
  "assignee_id",
  "calendar_owner_id",
  "host_user_id",
  "to_user_id",
  "target_user_id",
  "invitee_id",
  "owner", // storage.objects: who uploaded the file
]);

export const SPACE_COLUMNS = new Set(["owner_id", "space_id", "workspace_id"]);

/**
 * Tables whose user_id is the person, not the space, although they have no
 * second owner column: roles, XP and the account's own records. What moves
 * to the company in step 4 (settings, invoice profile, subscription) is not
 * here: today it is keyed by the space.
 */
export const PERSON_TABLES = new Set([
  "user_roles",
  "xp_events",
  "user_achievements",
  "unlocks",
  "admin_audit",
  "admin_dashboard_layouts",
  "admin_digest_sends",
  "admin_notify_prefs",
  "admin_sessions",
  "admin_trusted_devices",
  "app_sessions",
  "analytics_rate_limits",
  "account_lookup_attempts",
  "presence_last_seen",
  "username_reservations",
  "satisfaction_responses",
  "nps_responses",
  "bug_reports",
  "bug_report_uploads",
  "feature_requests",
  "task_reads",
  "note_dismissals",
  "jarvis_conversations",
  "jarvis_messages",
  "ai_user_caps",
  "error_events",
  "signup_attribution",
  "chat_email_log",
  "calendar_view_people",
  "custom_themes",
  // 37.2: keyed by the person although they have no second owner column.
  // Grady's files, suggestions and sales analyses go with the person, like
  // the conversations; calendar connections, subscriptions and their event
  // links are the person's own calendars in whatever space is active; note
  // links and mentions belong to the note, which is always the person's.
  "attachments",
  "jarvis_suggestions",
  "sales_analyses",
  "calendar_connections",
  "calendar_connection_calendars",
  "calendar_external_links",
  "calendar_subscriptions",
  "note_links",
  "note_mentions",
]);

/** Buckets whose first folder is the space, and those whose first folder is the person. */
export const SPACE_BUCKETS = new Set([
  "task-files",
  "invoices",
  "chat-attachments",
  "worker-avatars",
  "worker-documents",
  "deal-entry-files",
]);
// attachments: Grady's chat files under <person>/… (37.2).
export const PERSON_BUCKETS = new Set([
  "avatars",
  "bug-screenshots",
  "bug-attachments",
  "attachments",
]);

/** What a column means when it holds auth.uid(). `table` null = unknown. */
export function columnRole(
  table: string | null,
  column: string,
  facts: SchemaFacts,
): { role: UidRole; what: string } {
  const what = `${table ?? "?"}.${column}`;
  if (ACTOR_COLUMNS.has(column) || column.endsWith("_by")) return { role: "actor", what };
  // K36: contacts.user_id is the space, contacts.owner_id the person caring for it.
  if (table === "contacts" && column === "owner_id") return { role: "actor", what };
  if (SPACE_COLUMNS.has(column)) return { role: "space", what };
  if (column === "user_id") {
    if (!table) return { role: "review", what };
    if (table === "contacts") return { role: "space", what };
    if (PERSON_TABLES.has(table)) return { role: "actor", what };
    const columns = facts.columns(table);
    if (!columns) return { role: "review", what };
    if (columns.includes("owner_id") || columns.includes("space_id")) {
      return { role: "actor", what };
    }
    return { role: "space", what };
  }
  if (column === "id" && (table === "profiles" || table === "users")) {
    return { role: "actor", what };
  }
  return { role: "review", what };
}

/** What a plain variable or parameter means by its name. */
export function variableRole(name: string): UidRole | null {
  const bare = name.toLowerCase();
  if (/^_?(owner|space|ws|workspace|owner_id|space_id|workspace_id|sp)$/.test(bare)) return "space";
  if (
    /^_?(uid|user|user_id|me|person|actor|assignee|account|member|by|created_by|viewer|recipient|caller)$/.test(
      bare,
    )
  ) {
    return "actor";
  }
  return null;
}

const UID = "⟨UID⟩";

/** Replaces every spelling of auth.uid() with one token. */
export function markUid(text: string, aliases: string[] = []): string {
  let out = text
    .replace(/\(\s*select\s+auth\.uid\(\)\s+as\s+uid\s*\)/gi, UID)
    .replace(/\(\s*select\s+auth\.uid\(\)\s*\)/gi, UID)
    .replace(/auth\.uid\(\)/gi, UID);
  for (const alias of aliases) {
    out = out.replace(new RegExp(`(?<![\\w.$])${alias}(?!\\w)`, "g"), UID);
  }
  return out;
}

/** Variables a function fills with auth.uid(): `_uid uuid := auth.uid();`. */
export function uidAliases(source: string): string[] {
  const found = new Set<string>();
  const re =
    /(\w+)\s+uuid\s*(?::=|=|default)\s*(?:coalesce\(\s*)?(?:\(\s*select\s+)?auth\.uid\(\)/gi;
  for (const match of source.matchAll(re)) found.add(match[1]!);
  for (const match of source.matchAll(/select\s+auth\.uid\(\)\s+into\s+(\w+)/gi)) {
    found.add(match[1]!);
  }
  return [...found];
}

/** alias → table, from FROM / JOIN / UPDATE / INTO clauses and record declarations. */
export function aliasMap(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const keywords = new Set([
    "where",
    "on",
    "set",
    "join",
    "left",
    "right",
    "inner",
    "cross",
    "using",
    "group",
    "order",
    "limit",
    "union",
    "returning",
    "values",
    "select",
    "and",
    "or",
    "for",
    "when",
    "then",
    "as",
  ]);
  const re =
    /\b(?:from|join|update|into)\s+(?:only\s+)?(?:"?public"?\.)?"?(\w+)"?(?:\s+(?:as\s+)?(\w+))?/gi;
  for (const match of text.matchAll(re)) {
    const table = match[1]!.toLowerCase();
    map.set(table, table);
    const alias = match[2]?.toLowerCase();
    if (alias && !keywords.has(alias)) map.set(alias, table);
  }
  for (const match of text.matchAll(/(\w+)\s+public\.(\w+)\s*(?:;|:=)/gi)) {
    map.set(match[1]!.toLowerCase(), match[2]!.toLowerCase());
  }
  return map;
}

/** The table named last before `position` (the statement an unqualified column belongs to). */
function nearestTable(text: string, position: number): string | null {
  const before = text.slice(0, position);
  const re = /\b(?:from|update|into|join)\s+(?:only\s+)?(?:"?public"?\.)?"?(\w+)"?/gi;
  let last: string | null = null;
  for (const match of before.matchAll(re)) last = match[1]!.toLowerCase();
  return last;
}

type Context = {
  /** The table of the policy, or the tables of a trigger function. */
  ownTables: string[];
  /** Policies: unqualified columns are the policy table's. Functions: the nearest statement's. */
  unqualifiedFromOwnTable: boolean;
  facts: SchemaFacts;
};

const OPERAND = String.raw`(\(storage\.foldername\(name\)\)\[1\]|split_part\(name,\s*'/'(?:::text)?,\s*1\)|(?:public\.)?current_workspace_id\(\)|[\w.$]+)`;
const COMPARE = String.raw`(?:=|<>|!=|is\s+not\s+distinct\s+from|is\s+distinct\s+from)`;

function operandRole(
  operand: string,
  text: string,
  position: number,
  context: Context,
  aliases: Map<string, string>,
): Occurrence {
  const lower = operand.toLowerCase();
  if (lower.includes("foldername") || lower.startsWith("split_part")) {
    const bucket = /bucket_id\s*=\s*'([^']+)'/i.exec(text)?.[1];
    if (bucket && SPACE_BUCKETS.has(bucket)) return { role: "space", what: `${bucket}/<space>/…` };
    if (bucket && PERSON_BUCKETS.has(bucket))
      return { role: "actor", what: `${bucket}/<person>/…` };
    return { role: "review", what: `${bucket ?? "?"}: first folder` };
  }
  if (lower.endsWith("current_workspace_id()")) {
    return { role: "space", what: "current_workspace_id()" };
  }
  if (/^\$?\d+$/.test(lower) || /^'/.test(lower)) return { role: "review", what: operand };
  const parts = lower.split(".");
  if (parts.length === 1) {
    const name = parts[0]!;
    const asVariable = variableRole(name);
    if (name.startsWith("_") || name.startsWith("v_") || name.startsWith("p_")) {
      return { role: asVariable ?? "review", what: name };
    }
    const table = context.unqualifiedFromOwnTable
      ? (context.ownTables[0] ?? null)
      : (nearestTable(text, position) ?? context.ownTables[0] ?? null);
    return columnRole(table, name, context.facts);
  }
  const [qualifier, column] = [parts[parts.length - 2]!, parts[parts.length - 1]!];
  if (qualifier === "new" || qualifier === "old") {
    const roles = context.ownTables.map((table) => columnRole(table, column, context.facts));
    if (!roles.length) return columnRole(null, column, context.facts);
    const same = roles.every((r) => r.role === roles[0]!.role);
    return same
      ? { role: roles[0]!.role, what: `${qualifier}.${column} (${context.ownTables.join(", ")})` }
      : { role: "review", what: `${qualifier}.${column} (${context.ownTables.join(", ")})` };
  }
  const table = aliases.get(qualifier) ?? (context.facts.columns(qualifier) ? qualifier : null);
  return columnRole(table, column, context.facts);
}

/** Classifies every auth.uid() token in a text already passed through markUid. */
export function classifyMarked(text: string, context: Context): Occurrence[] {
  const aliases = aliasMap(text);
  const out: Occurrence[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(UID, from);
    if (at < 0) break;
    from = at + UID.length;
    // Drop the identifier the window may cut in half.
    const left = text.slice(Math.max(0, at - 300), at).replace(/^[\w.]*/, "");
    const right = text.slice(from, from + 200);
    out.push(classifyOne(text, at, left, right, context, aliases));
  }
  return out;
}

/**
 * The column of `insert into t (a, b, c) values (…)` / `select …` that the
 * position at `at` fills, when it sits at the top level of the values.
 */
export function insertColumn(text: string, at: number): { table: string; column: string } | null {
  const before = text.slice(0, at);
  const re =
    /insert\s+into\s+(?:public\.)?(\w+)(?:\s+as\s+\w+)?\s*\(([^)]*)\)\s*(?:values\s*\(|select\b)/gi;
  let last: RegExpExecArray | null = null;
  for (let match = re.exec(before); match; match = re.exec(before)) last = match;
  if (!last) return null;
  let depth = 0;
  let index = 0;
  for (const char of before.slice(last.index + last[0].length)) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === "," && depth === 0) index += 1;
    else if (char === ";") return null;
    if (depth < 0) return null;
  }
  if (depth !== 0) return null;
  const column = last[2]!.split(",")[index]?.trim().replace(/"/g, "");
  return column ? { table: last[1]!.toLowerCase(), column } : null;
}

function classifyOne(
  text: string,
  at: number,
  rawLeft: string,
  rawRight: string,
  context: Context,
  aliases: Map<string, string>,
): Occurrence {
  // Signed in at all?
  if (/^\s*\)?\s*is\s+(?:not\s+)?null\b/i.test(rawRight)) {
    return { role: "session", what: "is (not) null" };
  }
  // coalesce(auth.uid(), x) / coalesce(x, auth.uid()) stands where auth.uid() would.
  let left = rawLeft;
  let right = rawRight;
  let start = at;
  const first = /coalesce\(\s*$/i.exec(left);
  const second = /coalesce\(\s*[\w.$]+\s*,\s*$/i.exec(left);
  if (first && /^\s*,\s*[\w.$]+\s*\)/.test(right)) {
    left = left.slice(0, first.index);
    right = right.replace(/^\s*,\s*[\w.$]+\s*\)/, "");
    start = at - (rawLeft.length - first.index);
  } else if (second && /^\s*\)/.test(right)) {
    left = left.slice(0, second.index);
    right = right.replace(/^\s*\)/, "");
    start = at - (rawLeft.length - second.index);
  }
  // coalesce(calendar_owner_id, actor_id, user_id) = auth.uid(): whose calendar
  // an event is. The first column decides: a person there = the person.
  const coalesced =
    /coalesce\(\s*([\w.]+)\s*,[^()]*\)\s*(?:=|<>)\s*\(*\s*$/i.exec(left) ??
    /^\s*\)?\s*(?:=|<>)\s*coalesce\(\s*([\w.]+)\s*,/i.exec(right);
  if (coalesced) {
    const first = operandRole(coalesced[1]!, text, at, context, aliases);
    return {
      role: first.role === "actor" ? "actor" : "review",
      what: `coalesce(${first.what}, …)`,
    };
  }
  // The own space in a list of spaces.
  if (
    /(?:array\s*\[\s*|\bselect\s+)$/i.test(left) &&
    /^\s*(?:\]|union|as\s+space_id)/i.test(right)
  ) {
    return { role: "space", what: "own space in a list" };
  }
  // A comparison: UID = x / x = UID (casts and parentheses around either side).
  const rightCompare = new RegExp(
    String.raw`^\s*\)?\s*(?:::\w+)?\s*\)?\s*${COMPARE}\s*\(*\s*${OPERAND}`,
    "i",
  ).exec(right);
  const leftCompare = new RegExp(
    String.raw`${OPERAND}\s*\)?(?:::\w+)?\s*${COMPARE}\s*\(*\s*$`,
    "i",
  ).exec(left);
  const operand = leftCompare?.[1] ?? rightCompare?.[1];
  if (operand && !/^(?:any|all|select|case|coalesce|not)$/i.test(operand)) {
    return operandRole(operand, text, at, context, aliases);
  }
  // = any (…) and friends: the other side is a list.
  if (/^\s*\)?\s*=\s*any\b/i.test(right)) return { role: "review", what: "= any (…)" };
  // An assignment: new.created_by := auth.uid() / := case when … then auth.uid().
  const assign = /([\w.]+)\s*:=\s*(?:case\b[^;]*?\bthen\s+)?$/i.exec(left);
  if (assign) return operandRole(assign[1]!, text, at, context, aliases);
  // A value of an insert: insert into t (a, b) values (x, auth.uid()).
  const inserted = insertColumn(text, start);
  if (inserted) return columnRole(inserted.table, inserted.column, context.facts);
  // A function argument: has_role(auth.uid(), 'owner'), note_roles_of(auth.uid(), …).
  const call = /([\w.]+)\(((?:[^()]|\([^()]*\))*)$/.exec(left);
  if (call) {
    const fn = call[1]!.toLowerCase().replace(/^public\./, "");
    const index = (call[2]!.match(/,/g) ?? []).length;
    if (fn === "has_role") return { role: "actor", what: "has_role(…)" };
    const param = context.facts.paramName(fn, index);
    const role = param ? variableRole(param) : null;
    if (role) return { role, what: `${fn}(${param})` };
    return { role: "review", what: `${fn}(… #${index + 1})` };
  }
  return { role: "review", what: "other" };
}

/** Policy: the occurrences in USING and WITH CHECK. */
export function classifyPolicy(
  policy: { tablename: string; qual: string | null; with_check: string | null },
  facts: SchemaFacts,
): Occurrence[] {
  const context: Context = {
    ownTables: [policy.tablename],
    unqualifiedFromOwnTable: true,
    facts,
  };
  return [policy.qual, policy.with_check]
    .filter((e): e is string => !!e)
    .flatMap((expression) => classifyMarked(markUid(expression), context));
}

/**
 * Functions whose auth.uid() means the space although the surroundings say
 * otherwise: the parameter is named after a user, or auth.uid() is the
 * fallback of a coalesce. Matched on the occurrence's `what`.
 */
export const FUNCTION_OVERRIDES: Record<string, Array<{ what: RegExp; to: Occurrence }>> = {
  // The plan belongs to the space; the check lets the owner read their own.
  current_plan: [
    { what: /^_user_id$/, to: { role: "space", what: "_user_id = the space of the plan" } },
  ],
  // No company to work for: the own space.
  default_space_id: [
    { what: /^coalesce/, to: { role: "space", what: "own space as the default" } },
  ],
  // The day in the time zone of user_settings: the person or the company (step 4).
  user_today: [{ what: /^_user_id$/, to: { role: "review", what: "_user_id (user_settings)" } }],
};

/** Function: the occurrences in the body, variables filled with auth.uid() included. */
export function classifyFunction(
  fn: { name: string; source: string; triggerTables: string[] },
  facts: SchemaFacts,
): Occurrence[] {
  const aliases = uidAliases(fn.source);
  // The declarations themselves are not uses.
  const body = fn.source.replace(
    /(\w+)\s+uuid\s*(?::=|=|default)\s*(?:coalesce\(\s*)?(?:\(\s*select\s+)?auth\.uid\(\)/gi,
    "⟨DECL⟩",
  );
  const marked = markUid(body, aliases);
  const overrides = FUNCTION_OVERRIDES[fn.name] ?? [];
  return classifyMarked(marked, {
    ownTables: fn.triggerTables,
    unqualifiedFromOwnTable: false,
    facts,
  }).map((o) => overrides.find((r) => r.what.test(o.what))?.to ?? o);
}

/** One verdict per policy or function. */
export function verdict(occurrences: Occurrence[]): "rewrite" | "review" | "keep" {
  if (occurrences.some((o) => o.role === "space")) return "rewrite";
  if (occurrences.some((o) => o.role === "review")) return "review";
  return "keep";
}
