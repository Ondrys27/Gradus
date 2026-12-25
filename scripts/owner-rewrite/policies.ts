/**
 * 37.2 (path B of docs/vic-firem.md, step 2): rewrites the owner check of the
 * row level security policies from `auth.uid() = <space column>` to
 * `<space column> = any((select public.owned_spaces())::uuid[])`, leaving the
 * actor (actor_id, created_by, the person's own tables…) alone.
 *
 * Pure text over the deparsed expressions of pg_policies: every comparison of
 * a column (or a storage path) with auth.uid() is found, its column resolved
 * to a table (the subquery it sits in, else the policy's table) and judged by
 * columnRole() of classify.ts. Only "space" comparisons change; everything
 * else is reported with the reason it stays. Used by scripts/owner-rewrite-policies.ts
 * (the migrations) and by the owner equivalence test (nothing left to rewrite).
 */
import {
  aliasMap,
  columnRole,
  PERSON_BUCKETS,
  SPACE_BUCKETS,
  type SchemaFacts,
  type UidRole,
} from "./classify";

export type PolicyRow = {
  schemaname: string;
  tablename: string;
  policyname: string;
  permissive: string;
  roles: string[];
  cmd: string;
  qual: string | null;
  with_check: string | null;
};

export type Comparison = {
  /** The other side of the comparison, as written in the policy. */
  operand: string;
  op: "=" | "<>";
  /** schema-less table of the column, or the bucket for a storage path. */
  table: string | null;
  column: string;
  role: UidRole;
};

/** Every spelling of auth.uid() the deparser writes. */
const UID = String.raw`(?:\( SELECT auth\.uid\(\) AS uid\)|auth\.uid\(\))`;
/** auth.uid() as text: `(auth.uid())::text`, `(( SELECT auth.uid() AS uid))::text`. */
const UID_TEXT = String.raw`\(${UID}\)::text`;
const COLUMN = String.raw`(?:"?\w+"?\.)?"?\w+"?`;
const PATH = String.raw`split_part\(name, '/'::text, 1\)|\(storage\.foldername\(name\)\)\[1\]`;
const COALESCE = String.raw`COALESCE\([^()]*\)`;
const OPERAND = `(?:${PATH}|${COALESCE}|${COLUMN})`;

/** `(<operand> op <uid>)` or `(<uid> op <operand>)`, as the deparser parenthesises a comparison. */
const COMPARISON = new RegExp(
  String.raw`\((${OPERAND}) (=|<>) (${UID_TEXT}|${UID})\)|\((${UID_TEXT}|${UID}) (=|<>) (${OPERAND})\)`,
  "g",
);

/** The migrations scripts/owner-rewrite-policies.ts writes: `<stamp>_owner_policies_<n>.sql`. */
export const GENERATED = /_owner_policies_\d+\.sql$/;

export const OWNED = "SELECT public.owned_spaces()";

/** The table an unqualified column at `position` belongs to: the innermost subquery that has it. */
export function scopeTable(
  text: string,
  position: number,
  policyTable: string,
  column: string,
  facts: SchemaFacts,
): string | null {
  const opens: number[] = [];
  for (let i = 0; i < position; i += 1) {
    if (text[i] === "(") opens.push(i);
    else if (text[i] === ")") opens.pop();
  }
  for (let k = opens.length - 1; k >= 0; k -= 1) {
    const body = text.slice(opens[k]! + 1);
    if (!/^\s*SELECT\b/i.test(body)) continue;
    // FROM at the top level of this subquery.
    let depth = 0;
    for (let i = 0; i < body.length; i += 1) {
      const char = body[i];
      if (char === "(") depth += 1;
      else if (char === ")") {
        if (depth === 0) break;
        depth -= 1;
      } else if (
        depth === 0 &&
        /^\bFROM\s/i.test(body.slice(i, i + 5)) &&
        /\s/.test(body[i - 1] ?? " ")
      ) {
        const table = /^FROM\s+(?:"?public"?\.)?"?(\w+)"?/i.exec(body.slice(i))?.[1]?.toLowerCase();
        if (table && facts.columns(table)?.includes(column)) return table;
        break;
      }
    }
  }
  return facts.columns(policyTable)?.includes(column) ? policyTable : null;
}

function judge(
  text: string,
  position: number,
  operand: string,
  policyTable: string,
  facts: SchemaFacts,
): Omit<Comparison, "operand" | "op"> {
  if (/^split_part|^\(storage\.foldername/.test(operand)) {
    const bucket = /bucket_id = '([^']+)'/.exec(text)?.[1] ?? null;
    const role: UidRole =
      bucket && SPACE_BUCKETS.has(bucket)
        ? "space"
        : bucket && PERSON_BUCKETS.has(bucket)
          ? "actor"
          : "review";
    return { table: bucket, column: "<first folder>", role };
  }
  if (/^COALESCE/.test(operand)) {
    // Whose calendar an event is: the first column (a person) decides.
    const first = /^COALESCE\(\s*([\w.]+)/.exec(operand)![1]!;
    const role = columnRole(policyTable, first, facts).role;
    return { table: policyTable, column: operand, role: role === "actor" ? "actor" : "review" };
  }
  const parts = operand.replace(/"/g, "").toLowerCase().split(".");
  const column = parts[parts.length - 1]!;
  let table: string | null;
  if (parts.length === 2) {
    const qualifier = parts[0]!;
    table = aliasMap(text).get(qualifier) ?? (facts.columns(qualifier) ? qualifier : null);
  } else {
    table = scopeTable(text, position, policyTable, column, facts);
  }
  return { table, column, role: columnRole(table, column, facts).role };
}

/**
 * Rewrites the space comparisons of one expression. `found` lists every
 * comparison with auth.uid(); `stray` counts the auth.uid() outside any
 * recognised comparison (is not null, function arguments…), which stay.
 */
export function rewriteExpression(
  text: string,
  policyTable: string,
  facts: SchemaFacts,
): { text: string; found: Comparison[]; stray: number } {
  const found: Comparison[] = [];
  let matched = 0;
  const out = text.replace(COMPARISON, (whole, l1, op1, u1, u2, op2, r2, offset: number) => {
    const operand = (l1 ?? r2) as string;
    const op = (op1 ?? op2) as "=" | "<>";
    const uid = (u1 ?? u2) as string;
    matched += 1;
    const verdict = judge(text, offset, operand, policyTable, facts);
    found.push({ operand, op, ...verdict });
    if (verdict.role !== "space") return whole;
    const asText = uid.endsWith("::text");
    if (asText !== verdict.column.startsWith("<")) {
      throw new Error(`${policyTable}: unexpected comparison ${whole}`);
    }
    const list = `(${OWNED})::${asText ? "text" : "uuid"}[]`;
    return `(${operand} ${op === "=" ? "= ANY" : "<> ALL"} (${list}))`;
  });
  const total = (text.match(/auth\.uid\(\)/g) ?? []).length;
  return { text: out, found, stray: total - matched };
}

export type PolicyPlan = {
  policy: PolicyRow;
  /** The policy with the space comparisons rewritten (same name, command, roles). */
  next: PolicyRow;
  rewritten: Comparison[];
  kept: Comparison[];
  stray: number;
};

export function planPolicy(policy: PolicyRow, facts: SchemaFacts): PolicyPlan {
  const parts = [policy.qual, policy.with_check].map((e) =>
    e === null ? null : rewriteExpression(e, policy.tablename, facts),
  );
  const found = parts.flatMap((p) => p?.found ?? []);
  return {
    policy,
    next: { ...policy, qual: parts[0]?.text ?? null, with_check: parts[1]?.text ?? null },
    rewritten: found.filter((c) => c.role === "space"),
    kept: found.filter((c) => c.role !== "space"),
    stray: parts.reduce((n, p) => n + (p?.stray ?? 0), 0),
  };
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** drop policy + create policy with the same name, command, roles, USING and WITH CHECK. */
export function policySql(policy: PolicyRow): string {
  const on = `${ident(policy.schemaname)}.${ident(policy.tablename)}`;
  const roles = policy.roles.map((r) => (r === "public" ? "public" : ident(r))).join(", ");
  const lines = [
    `drop policy ${ident(policy.policyname)} on ${on};`,
    `create policy ${ident(policy.policyname)} on ${on}`,
    `  as ${policy.permissive.toLowerCase()} for ${policy.cmd.toLowerCase()} to ${roles}`,
  ];
  if (policy.qual !== null) lines.push(`  using (${policy.qual})`);
  if (policy.with_check !== null) lines.push(`  with check (${policy.with_check})`);
  lines[lines.length - 1] += ";";
  return lines.join("\n");
}
