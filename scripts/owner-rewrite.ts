/**
 * Lists the policies and functions that compare the owner of a space with
 * auth.uid() (37.1, path B of docs/vic-firem.md) into docs/vic-firem-seznam.md,
 * so 37.2 (policies) and 37.3 (functions) know what to rewrite. Every
 * migration runs in PGlite; the classification rules (space vs. actor) are in
 * scripts/owner-rewrite/classify.ts.
 *
 *   bun scripts/owner-rewrite.ts
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import {
  applyMigrations,
  migrationFiles,
  openStubbedDb,
  pgSession,
} from "../src/lib/supabase/pglite-harness";
import {
  classifyFunction,
  classifyPolicy,
  verdict,
  type Occurrence,
  type SchemaFacts,
} from "./owner-rewrite/classify";

const OUT = path.join(process.cwd(), "docs/vic-firem-seznam.md");

const db = await openStubbedDb();
const files = migrationFiles();
await applyMigrations(db, files);
const { rows } = pgSession(() => db);

const columnRows = await rows<{ table: string; columns: string[] }>(
  `select c.relname::text as table, array_agg(a.attname::text order by a.attnum) as columns
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where n.nspname = 'public' and c.relkind in ('r', 'v')
   group by c.relname`,
);
const columns = new Map(columnRows.map((r) => [r.table, r.columns]));
const paramRows = await rows<{ name: string; args: string[] | null }>(
  `select p.proname::text as name, p.proargnames::text[] as args
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'`,
);
const params = new Map<string, string[]>();
for (const { name, args } of paramRows) if (args && !params.has(name)) params.set(name, args);
const facts: SchemaFacts = {
  columns: (table) => columns.get(table),
  paramName: (fn, index) => params.get(fn)?.[index],
};

type Policy = {
  schemaname: string;
  tablename: string;
  policyname: string;
  cmd: string;
  permissive: string;
  qual: string | null;
  with_check: string | null;
};
const policies = (
  await rows<Policy>(
    `select schemaname::text, tablename::text, policyname::text, cmd, permissive, qual, with_check
     from pg_policies order by schemaname, tablename, policyname`,
  )
).filter((p) => `${p.qual ?? ""} ${p.with_check ?? ""}`.includes("auth.uid()"));
const tablesWithRls = await rows<{ n: number }>(
  `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'storage') and c.relkind = 'r' and c.relrowsecurity`,
);
const allPolicies = await rows<{ n: number }>(`select count(*)::int as n from pg_policies`);

type Fn = {
  name: string;
  signature: string;
  source: string;
  definer: boolean;
  triggerTables: string[];
};
const functions = await rows<Fn>(
  `select p.proname::text as name, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature,
          p.prosrc as source, p.prosecdef as definer,
          array(select distinct t.tgrelid::regclass::text from pg_trigger t where t.tgfoid = p.oid)
            as "triggerTables"
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosrc like '%auth.uid()%'
   order by 1`,
);

const LABEL: Record<Occurrence["role"], string> = {
  space: "prostor",
  actor: "aktér",
  session: "přihlášený",
  review: "nejasné",
};
const describe = (occurrences: Occurrence[]) => {
  const counts = new Map<string, number>();
  for (const o of occurrences) {
    const key = `${o.what} (${LABEL[o.role]})`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([key, n]) => (n > 1 ? `${key} ×${n}` : key))
    .join("; ")
    .replace(/\|/g, "\\|");
};

const policyRows = policies.map((p) => {
  const occurrences = classifyPolicy(
    { tablename: p.tablename, qual: p.qual, with_check: p.with_check },
    facts,
  );
  return { ...p, occurrences, verdict: verdict(occurrences) };
});
const functionRows = functions.map((f) => {
  const triggerTables = f.triggerTables.map((t) => t.replace(/^public\./, ""));
  const occurrences = classifyFunction({ name: f.name, source: f.source, triggerTables }, facts);
  return { ...f, occurrences, verdict: verdict(occurrences) };
});

const count = <T extends { verdict: string }>(list: T[], v: string) =>
  list.filter((x) => x.verdict === v).length;

function policyTable(list: typeof policyRows): string[] {
  const out = ["| Tabulka | Pravidlo | Příkaz | auth.uid() jako |", "|---|---|---|---|"];
  for (const p of list) {
    const table = p.schemaname === "public" ? p.tablename : `${p.schemaname}.${p.tablename}`;
    const restrictive = p.permissive === "RESTRICTIVE" ? " (restriktivní)" : "";
    out.push(
      `| ${table} | ${p.policyname}${restrictive} | ${p.cmd} | ${describe(p.occurrences)} |`,
    );
  }
  return out;
}
function functionTable(list: typeof functionRows): string[] {
  const out = ["| Funkce | Definer | auth.uid() jako |", "|---|---|---|"];
  for (const f of list) {
    const trigger = f.triggerTables.length ? ` · trigger na ${f.triggerTables.join(", ")}` : "";
    out.push(
      `| \`${f.signature}\`${trigger} | ${f.definer ? "ano" : "ne"} | ${describe(f.occurrences)} |`,
    );
  }
  return out;
}

const lines = [
  "# Víc firem: co přepsat (37.1)",
  "",
  "Vygenerováno `bun scripts/owner-rewrite.ts` ze všech migrací v PGlite",
  `(poslední ${files[files.length - 1]}). Needitovat ručně, po změně migrací spustit znovu.`,
  "Plán je v [vic-firem.md](vic-firem.md), cesta B, kroky 2 a 3.",
  "",
  "Pravidla přepsala 37.2 (`bun scripts/owner-rewrite-policies.ts`, migrace",
  "`*_owner_policies_*.sql`). Co zůstalo s `auth.uid()` u sloupce prostoru, je osobní",
  "(člověk, ne firma); výjimky s důvodem jsou v `OWNER_CHECK_EXCEPTIONS`",
  "v `src/lib/supabase/owner-equivalence.test.ts`.",
  "",
  "Každý výskyt `auth.uid()` (i proměnné, kterou funkce z `auth.uid()` naplní) je",
  "zařazený podle okolí (pravidla v `scripts/owner-rewrite/classify.ts`):",
  "",
  "- **prostor**: porovnává se s majitelem nebo prostorem (`user_id` firemní tabulky,",
  "  `owner_id`, `space_id`, vlastní prostor v seznamu prostorů). Tohle 37.2 a 37.3",
  "  přepíší na `owned_spaces()` / `is_space_owner()`.",
  "- **aktér**: člověk, který jedná nebo o kterého jde (`actor_id`, `created_by`,",
  "  `completed_by`, `sender_*`, `assignee_id`, účet v `memberships` / `workers`,",
  "  `has_role`). Toho se přepis nedotkne.",
  "- **přihlášený**: jen `auth.uid() is (not) null`.",
  "- **nejasné**: okolí nic neříká, rozhodne člověk při přepisu.",
  "",
  "`current_workspace_id()` samo `auth.uid()` neporovnává (jen přes `default_space_id()`",
  "a `is_space_member()`), přepisuje se spolu s nimi v 37.3.",
  "",
  "Zařazení je strojové. Pravidla a funkce se smíšeným výskytem přepisují jen část",
  "„prostor“; výsledek vždy hlídá `src/lib/supabase/owner-equivalence.test.ts`.",
  "",
  "## Souhrn",
  "",
  `- Pravidla: ${allPolicies[0]!.n} na ${tablesWithRls[0]!.n} tabulkách s RLS, z toho ${policies.length} s \`auth.uid()\`:`,
  `  ${count(policyRows, "rewrite")} přepsat, ${count(policyRows, "review")} projít ručně, ${count(policyRows, "keep")} nechat (jen aktér).`,
  `- Funkce s \`auth.uid()\`: ${functions.length}: ${count(functionRows, "rewrite")} přepsat,`,
  `  ${count(functionRows, "review")} projít ručně, ${count(functionRows, "keep")} nechat (jen aktér nebo přihlášený).`,
  "",
  "## Pravidla k přepsání (37.2)",
  "",
  ...policyTable(policyRows.filter((p) => p.verdict === "rewrite")),
  "",
  "## Pravidla projít ručně",
  "",
  ...policyTable(policyRows.filter((p) => p.verdict === "review")),
  "",
  "## Pravidla jen s aktérem (nechat)",
  "",
  ...policyTable(policyRows.filter((p) => p.verdict === "keep")),
  "",
  "## Funkce k přepsání (37.3)",
  "",
  ...functionTable(functionRows.filter((f) => f.verdict === "rewrite")),
  "",
  "## Funkce projít ručně",
  "",
  ...functionTable(functionRows.filter((f) => f.verdict === "review")),
  "",
  "## Funkce jen s aktérem nebo přihlášeným (nechat)",
  "",
  ...functionTable(functionRows.filter((f) => f.verdict === "keep")),
  "",
];

writeFileSync(OUT, lines.join("\n"));
console.log(
  `docs/vic-firem-seznam.md: ${policies.length} policies (${count(policyRows, "rewrite")} rewrite, ${count(policyRows, "review")} review), ` +
    `${functions.length} functions (${count(functionRows, "rewrite")} rewrite, ${count(functionRows, "review")} review)`,
);
await db.close();
