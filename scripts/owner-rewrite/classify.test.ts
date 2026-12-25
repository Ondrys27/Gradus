import { describe, expect, it } from "vitest";
import {
  classifyFunction,
  classifyPolicy,
  columnRole,
  insertColumn,
  markUid,
  uidAliases,
  verdict,
  type SchemaFacts,
} from "./classify";

const COLUMNS: Record<string, string[]> = {
  deals: ["id", "user_id", "assignee_id", "created_by"],
  contacts: ["id", "user_id", "owner_id", "created_by"],
  memberships: ["user_id", "space_id", "role", "status"],
  workers: ["id", "owner_id", "user_id", "status"],
  admin_audit: ["user_id", "action"],
  worker_invites: ["owner_id", "invitee_id"],
  notes: ["id", "user_id", "space_id"],
  crm_tasks: ["id", "user_id", "created_by", "completed_by"],
};
const facts: SchemaFacts = {
  columns: (table) => COLUMNS[table],
  paramName: (fn, index) =>
    ({ has_section_access: ["_owner", "_section", "_level"], note_roles_of: ["_user", "_note"] })[
      fn
    ]?.[index],
};

const roles = (list: Array<{ role: string }>) => list.map((o) => o.role);

describe("columnRole", () => {
  it("tells the space from the person by table and column", () => {
    expect(columnRole("deals", "user_id", facts).role).toBe("space");
    expect(columnRole("deals", "assignee_id", facts).role).toBe("actor");
    expect(columnRole("memberships", "user_id", facts).role).toBe("actor");
    expect(columnRole("memberships", "space_id", facts).role).toBe("space");
    expect(columnRole("workers", "owner_id", facts).role).toBe("space");
    expect(columnRole("workers", "user_id", facts).role).toBe("actor");
    // K36: the contact's owner is the person caring for it, user_id the space.
    expect(columnRole("contacts", "owner_id", facts).role).toBe("actor");
    expect(columnRole("contacts", "user_id", facts).role).toBe("space");
    expect(columnRole("xp_events", "user_id", facts).role).toBe("actor");
    expect(columnRole("profiles", "id", facts).role).toBe("actor");
    expect(columnRole("anything", "published_by", facts).role).toBe("actor");
    expect(columnRole(null, "user_id", facts).role).toBe("review");
    expect(columnRole("unknown_table", "user_id", facts).role).toBe("review");
  });
});

describe("classifyPolicy", () => {
  it("finds the owner check of a shared table", () => {
    const found = classifyPolicy(
      {
        tablename: "deals",
        qual: "((( SELECT auth.uid() AS uid) = user_id) OR (user_id = ANY (( SELECT section_spaces('pipeline'::text, 'view'::text) AS section_spaces))))",
        with_check: null,
      },
      facts,
    );
    expect(found).toEqual([{ role: "space", what: "deals.user_id" }]);
    expect(verdict(found)).toBe("rewrite");
  });

  it("leaves the actor next to the owner", () => {
    const found = classifyPolicy(
      {
        tablename: "deals",
        qual: "((( SELECT auth.uid() AS uid) = user_id) OR ((assignee_id = ( SELECT auth.uid() AS uid)) AND true))",
        with_check: "(created_by = auth.uid())",
      },
      facts,
    );
    expect(roles(found)).toEqual(["space", "actor", "actor"]);
    expect(verdict(found)).toBe("rewrite");
  });

  it("reads aliases of subqueries", () => {
    const found = classifyPolicy(
      {
        tablename: "notes",
        qual: "(EXISTS ( SELECT 1 FROM workers w WHERE ((w.owner_id = ( SELECT auth.uid() AS uid)) AND (w.user_id IS NOT NULL))))",
        with_check: null,
      },
      facts,
    );
    expect(found).toEqual([{ role: "space", what: "workers.owner_id" }]);
  });

  it("keeps a policy that only knows the person", () => {
    const found = classifyPolicy(
      {
        tablename: "memberships",
        qual: "((user_id = auth.uid()) AND (space_id = ANY (permitted_spaces('x'::text, 'y'::text))))",
        with_check: null,
      },
      facts,
    );
    expect(found).toEqual([{ role: "actor", what: "memberships.user_id" }]);
    expect(verdict(found)).toBe("keep");
  });

  it("reads storage paths by bucket", () => {
    const path = (bucket: string) =>
      classifyPolicy(
        {
          tablename: "objects",
          qual: `((bucket_id = '${bucket}'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))`,
          with_check: null,
        },
        facts,
      )[0]!.role;
    expect(path("avatars")).toBe("actor");
    expect(path("task-files")).toBe("space");
    expect(path("attachments")).toBe("actor");
    expect(path("no-such-bucket")).toBe("review");
    const split = classifyPolicy(
      {
        tablename: "objects",
        qual: "((bucket_id = 'task-files'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text))",
        with_check: null,
      },
      facts,
    );
    expect(roles(split)).toEqual(["space"]);
  });
});

describe("classifyFunction", () => {
  it("follows variables filled with auth.uid() and skips their declaration", () => {
    const source = `declare _uid uuid := auth.uid(); begin
      if _uid is null then return false; end if;
      return exists (select 1 from public.memberships m where m.user_id = _uid)
        or exists (select 1 from public.deals d where d.user_id = _uid); end;`;
    expect(uidAliases(source)).toEqual(["_uid"]);
    const found = classifyFunction({ name: "f", source, triggerTables: [] }, facts);
    expect(roles(found)).toEqual(["session", "actor", "space"]);
  });

  it("knows the own space in a list of spaces", () => {
    const source = `select case when auth.uid() is null then '{}'::uuid[] else array(
      select auth.uid() union all select m.space_id from public.memberships m
      where m.user_id = auth.uid() and m.status = 'active') end`;
    const found = classifyFunction({ name: "member_spaces", source, triggerTables: [] }, facts);
    expect(roles(found)).toEqual(["session", "space", "actor"]);
  });

  it("reads parameters, triggers, inserts, coalesce and role checks", () => {
    const owner = classifyFunction(
      { name: "f", source: "select coalesce(auth.uid() = _owner, false)", triggerTables: [] },
      facts,
    );
    expect(roles(owner)).toEqual(["space"]);
    const trigger = classifyFunction(
      {
        name: "crm_tasks_guard",
        source:
          "begin new.created_by := auth.uid(); new.completed_by := case when x then auth.uid() end; end",
        triggerTables: ["crm_tasks"],
      },
      facts,
    );
    expect(roles(trigger)).toEqual(["actor", "actor"]);
    const audit = classifyFunction(
      {
        name: "f",
        source: "insert into public.admin_audit (user_id, action) values (auth.uid(), 'update');",
        triggerTables: [],
      },
      facts,
    );
    expect(audit).toEqual([{ role: "actor", what: "admin_audit.user_id" }]);
    const invite = classifyFunction(
      {
        name: "f",
        source:
          "select 1 from public.worker_invites i where i.invitee_id = coalesce(auth.uid(), _user)",
        triggerTables: [],
      },
      facts,
    );
    expect(invite).toEqual([{ role: "actor", what: "worker_invites.invitee_id" }]);
    const calls = classifyFunction(
      {
        name: "f",
        source:
          "select public.has_role(auth.uid(), 'owner') and public.has_section_access(auth.uid(), 'x', 'view') and public.note_roles_of(auth.uid(), null) is null and public.mystery(auth.uid())",
        triggerTables: [],
      },
      facts,
    );
    expect(roles(calls)).toEqual(["actor", "space", "actor", "review"]);
  });

  it("applies the overrides where the name misleads", () => {
    const found = classifyFunction(
      {
        name: "current_plan",
        source:
          "begin if auth.uid() is not null and _user_id is distinct from auth.uid() then raise exception 'x'; end if; end",
        triggerTables: [],
      },
      facts,
    );
    expect(roles(found)).toEqual(["session", "space"]);
  });
});

describe("helpers", () => {
  it("marks every spelling of auth.uid()", () => {
    expect(markUid("( SELECT auth.uid() AS uid) = (select auth.uid()) or auth.uid()")).toBe(
      "⟨UID⟩ = ⟨UID⟩ or ⟨UID⟩",
    );
  });

  it("finds the column an insert value fills", () => {
    const text = "insert into public.t (a, b, c) values (now(), coalesce(x, y), ";
    expect(insertColumn(text, text.length)).toEqual({ table: "t", column: "c" });
    const closed = "insert into public.t (a) values (1); select ";
    expect(insertColumn(closed, closed.length)).toBeNull();
  });

  it("gives one verdict", () => {
    expect(
      verdict([
        { role: "actor", what: "" },
        { role: "review", what: "" },
      ]),
    ).toBe("review");
    expect(verdict([{ role: "session", what: "" }])).toBe("keep");
  });
});
