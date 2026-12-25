import { describe, expect, it } from "vitest";
import type { SchemaFacts } from "./classify";
import { planPolicy, policySql, rewriteExpression, scopeTable, type PolicyRow } from "./policies";

const COLUMNS: Record<string, string[]> = {
  deals: ["id", "user_id", "assignee_id"],
  tasks: ["id", "user_id"],
  notes: ["id", "user_id", "space_id"],
  note_links: ["id", "user_id", "note_id", "task_id"],
  workers: ["id", "owner_id", "user_id"],
  profiles: ["id"],
  memberships: ["user_id", "space_id"],
  space_tutorials: ["user_id", "space_id"],
  calendar_events: ["id", "user_id", "actor_id", "calendar_owner_id"],
  jarvis_suggestions: ["id", "user_id"],
};
const facts: SchemaFacts = { columns: (t) => COLUMNS[t], paramName: () => undefined };
const OWNED_UUID = "((SELECT public.owned_spaces())::uuid[])";

describe("rewriteExpression", () => {
  it("rewrites the owner check in both orders and both spellings", () => {
    const shared = rewriteExpression(
      "((( SELECT auth.uid() AS uid) = user_id) OR (user_id = ANY (( SELECT section_spaces('pipeline'::text, 'view'::text) AS section_spaces)::uuid[])))",
      "deals",
      facts,
    );
    expect(shared.text).toBe(
      `((user_id = ANY ${OWNED_UUID}) OR (user_id = ANY (( SELECT section_spaces('pipeline'::text, 'view'::text) AS section_spaces)::uuid[])))`,
    );
    expect(shared.found).toMatchObject([{ table: "deals", column: "user_id", role: "space" }]);
    expect(rewriteExpression("(user_id = auth.uid())", "deals", facts).text).toBe(
      `(user_id = ANY ${OWNED_UUID})`,
    );
  });

  it("turns <> into <> all", () => {
    const out = rewriteExpression(
      "((user_id = ( SELECT auth.uid() AS uid)) AND (space_id <> ( SELECT auth.uid() AS uid)))",
      "space_tutorials",
      facts,
    );
    expect(out.text).toBe(
      `((user_id = ( SELECT auth.uid() AS uid)) AND (space_id <> ALL ${OWNED_UUID}))`,
    );
  });

  it("leaves the actor and the person's own tables alone", () => {
    const actor = "((assignee_id = ( SELECT auth.uid() AS uid)) AND true)";
    expect(rewriteExpression(actor, "deals", facts)).toMatchObject({
      text: actor,
      found: [{ column: "assignee_id", role: "actor" }],
    });
    const person = "(( SELECT auth.uid() AS uid) = user_id)";
    expect(rewriteExpression(person, "jarvis_suggestions", facts).text).toBe(person);
    expect(rewriteExpression(person, "notes", facts).text).toBe(person);
    const memberships =
      "((( SELECT auth.uid() AS uid) = user_id) OR (( SELECT auth.uid() AS uid) = space_id))";
    expect(rewriteExpression(memberships, "memberships", facts).text).toBe(
      `((( SELECT auth.uid() AS uid) = user_id) OR (space_id = ANY ${OWNED_UUID}))`,
    );
  });

  it("keeps whose calendar an event is (a person first)", () => {
    const text = "(COALESCE(calendar_owner_id, actor_id, user_id) = ( SELECT auth.uid() AS uid))";
    expect(rewriteExpression(text, "calendar_events", facts)).toMatchObject({
      text,
      found: [{ role: "actor" }],
    });
  });

  it("resolves columns of subqueries and aliases", () => {
    const text =
      "((( SELECT auth.uid() AS uid) = user_id) AND ((task_id IS NULL) OR (EXISTS ( SELECT 1\n   FROM tasks t\n  WHERE ((t.id = note_links.task_id) AND (t.user_id = ( SELECT auth.uid() AS uid)))))))";
    const out = rewriteExpression(text, "note_links", facts);
    expect(out.found.map((c) => `${c.table}.${c.column}:${c.role}`)).toEqual([
      "note_links.user_id:actor",
      "tasks.user_id:space",
    ]);
    expect(out.text).toContain(`(t.user_id = ANY ${OWNED_UUID})`);
    const workers =
      "(id IN ( SELECT w.user_id\n   FROM workers w\n  WHERE ((w.owner_id = ( SELECT auth.uid() AS uid)) AND (w.user_id IS NOT NULL))))";
    expect(rewriteExpression(workers, "profiles", facts).text).toContain(
      `(w.owner_id = ANY ${OWNED_UUID})`,
    );
    const unqualified =
      "(EXISTS ( SELECT 1\n   FROM tasks\n  WHERE ((id = 1) AND (user_id = auth.uid()))))";
    expect(
      scopeTable(unqualified, unqualified.indexOf("user_id ="), "notes", "user_id", facts),
    ).toBe("tasks");
  });

  it("reads storage paths by bucket, as text", () => {
    const tasks = rewriteExpression(
      "((bucket_id = 'task-files'::text) AND ((split_part(name, '/'::text, 1) = (auth.uid())::text) OR (owner = auth.uid())))",
      "objects",
      facts,
    );
    expect(tasks.text).toBe(
      "((bucket_id = 'task-files'::text) AND ((split_part(name, '/'::text, 1) = ANY ((SELECT public.owned_spaces())::text[])) OR (owner = auth.uid())))",
    );
    const own =
      "((bucket_id = 'attachments'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))";
    expect(rewriteExpression(own, "objects", facts).text).toBe(own);
  });

  it("counts auth.uid() outside a comparison", () => {
    expect(
      rewriteExpression(
        "(has_role(auth.uid(), 'owner'::app_role) OR (auth.uid() IS NOT NULL))",
        "x",
        facts,
      ).stray,
    ).toBe(2);
  });
});

describe("planPolicy and policySql", () => {
  const policy: PolicyRow = {
    schemaname: "public",
    tablename: "deals",
    policyname: "deals_update_workspace",
    permissive: "PERMISSIVE",
    roles: ["authenticated"],
    cmd: "UPDATE",
    qual: "(( SELECT auth.uid() AS uid) = user_id)",
    with_check: "(( SELECT auth.uid() AS uid) = user_id)",
  };

  it("keeps the name, command, roles and both expressions", () => {
    const plan = planPolicy(policy, facts);
    expect(plan.rewritten).toHaveLength(2);
    expect(plan.next).toMatchObject({
      policyname: policy.policyname,
      cmd: "UPDATE",
      roles: ["authenticated"],
      qual: `(user_id = ANY ${OWNED_UUID})`,
      with_check: `(user_id = ANY ${OWNED_UUID})`,
    });
    expect(policySql(plan.next)).toBe(
      [
        'drop policy "deals_update_workspace" on "public"."deals";',
        'create policy "deals_update_workspace" on "public"."deals"',
        '  as permissive for update to "authenticated"',
        `  using ((user_id = ANY ${OWNED_UUID}))`,
        `  with check ((user_id = ANY ${OWNED_UUID}));`,
      ].join("\n"),
    );
  });

  it("writes an insert policy without USING and a restrictive one as such", () => {
    const sql = policySql({
      ...policy,
      permissive: "RESTRICTIVE",
      cmd: "INSERT",
      qual: null,
      with_check: "(user_id = auth.uid())",
    });
    expect(sql).toContain("as restrictive for insert");
    expect(sql).not.toContain("using");
    expect(sql.endsWith("with check ((user_id = auth.uid()));")).toBe(true);
  });
});
