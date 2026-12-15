import { describe, expect, it } from "vitest";
import {
  FULL_SCOPE,
  accessOverview,
  dealsInSight,
  everythingAccess,
  grantedCount,
  moveTargets,
  movedOutOfSight,
  sameScope,
  scopeFromRow,
  scopeToRow,
  sectionMode,
  setSectionMode,
  templateAccess,
  templateOfAccess,
  visibleStages,
  visibleTables,
  type AccessValue,
} from "./data-scope";
import { RIGHTS_SECTIONS } from "@/lib/analytics/events";
import { GRANT_SECTIONS, actionsOf, toggleGrant, type PermissionGrants } from "./permissions-catalog";

const tables = [
  { id: "t-unreached", system_key: "unreached" },
  { id: "t-no-answer", system_key: "no_answer" },
  { id: "t-failed", system_key: "failed" },
  { id: "t-follow", system_key: "follow_up" },
  { id: "t-own", system_key: null },
];

const none: AccessValue = { grants: {}, scope: FULL_SCOPE };

describe("a section has three states and is never on with nothing in it", () => {
  it("switches a section on as all of it", () => {
    const on = setSectionMode(none, "milestones", "all");
    expect(on.grants.milestones).toEqual(actionsOf("milestones"));
    expect(sectionMode(on, "milestones")).toBe("all");
    expect(sectionMode(none, "milestones")).toBe("off");
  });

  it("reads as selected once a right is switched off, counting the rest", () => {
    const on = setSectionMode(none, "pipeline", "all");
    const fewer = { ...on, grants: toggleGrant(on.grants, "pipeline", "delete", false) };
    expect(sectionMode(fewer, "pipeline")).toBe("selected");
    expect(grantedCount(fewer.grants, "pipeline")).toEqual({ granted: 6, total: 7 });
    expect(grantedCount(on.grants, "pipeline")).toEqual({ granted: 7, total: 7 });
  });

  it("reads as selected when only some tables or stages are seen", () => {
    const on = setSectionMode(none, "cold_calling", "all");
    const narrowed = { ...on, scope: { ...on.scope, contactTables: ["t-unreached"] } };
    expect(sectionMode(narrowed, "cold_calling")).toBe("selected");
    // "All" again shows every table: the scope goes with it.
    const all = setSectionMode(narrowed, "cold_calling", "all");
    expect(all.scope).toEqual(FULL_SCOPE);
    expect(sectionMode(all, "cold_calling")).toBe("all");
  });

  it("switches off the whole section, rights only", () => {
    const on = setSectionMode(
      { grants: {}, scope: { ...FULL_SCOPE, stages: ["s1"] } },
      "milestones",
      "all",
    );
    const off = setSectionMode(on, "milestones", "off");
    expect(off.grants.milestones).toBeUndefined();
    expect(off.scope.stages).toEqual(["s1"]);
  });

  it("gives everything in one click", () => {
    const everything = everythingAccess();
    for (const section of GRANT_SECTIONS) {
      expect(sectionMode(everything, section)).toBe("all");
    }
  });
});

describe("templates with a scope", () => {
  it("lets a cold caller see the calling tables and move anywhere", () => {
    const access = templateAccess("coldCaller", tables);
    expect(access.scope.contactTables?.sort()).toEqual(["t-follow", "t-no-answer", "t-unreached"]);
    expect(access.scope.moveTables).toBeNull();
    expect(templateOfAccess(access, tables)).toBe("coldCaller");
    // Every table makes it a custom choice.
    expect(templateOfAccess({ ...access, scope: FULL_SCOPE }, tables)).toBeNull();
  });

  it("falls back to every table where the company has none of them", () => {
    expect(templateAccess("coldCaller", [{ id: "x", system_key: null }]).scope).toEqual(FULL_SCOPE);
  });

  it("recognises the other templates without a scope", () => {
    expect(templateOfAccess(templateAccess("sales", tables), tables)).toBe("sales");
    expect(templateOfAccess(everythingAccess(), tables)).toBe("all");
  });
});

describe("what the worker's screens draw", () => {
  it("shows the tables seen and offers the move targets", () => {
    const scope = { ...FULL_SCOPE, contactTables: ["t-unreached", "t-no-answer"], moveTables: ["t-failed"] };
    expect(visibleTables(tables, scope).map((t) => t.id)).toEqual(["t-unreached", "t-no-answer"]);
    expect(moveTargets(tables, scope).map((t) => t.id)).toEqual(["t-failed"]);
    expect(moveTargets(tables, FULL_SCOPE)).toHaveLength(tables.length);
    expect(movedOutOfSight("t-failed", scope)).toBe(true);
    expect(movedOutOfSight("t-no-answer", scope)).toBe(false);
    expect(movedOutOfSight("t-failed", FULL_SCOPE)).toBe(false);
  });

  it("narrows the deals as the database does for a worker", () => {
    const deals = [
      { id: "1", stage_id: "a", assignee_id: "me", assignees: [{ assignee_id: "me" }] },
      { id: "2", stage_id: "a", assignee_id: "boss", assignees: [{ assignee_id: "boss" }, { assignee_id: "me" }] },
      { id: "3", stage_id: "b", assignee_id: "boss", assignees: [] },
    ];
    const ids = (list: { id: string }[]) => list.map((deal) => deal.id);
    expect(ids(dealsInSight(deals, FULL_SCOPE, false, "me"))).toEqual(["1", "2", "3"]);
    expect(ids(dealsInSight(deals, FULL_SCOPE, true, "me"))).toEqual(["1", "2"]);
    expect(ids(dealsInSight(deals, { ...FULL_SCOPE, stages: ["b"] }, false, "me"))).toEqual(["3"]);
    // A person who has not accepted yet is on no deal.
    expect(dealsInSight(deals, FULL_SCOPE, true, null)).toEqual([]);
  });

  it("draws only the stages seen", () => {
    const stages = [{ id: "a" }, { id: "b" }];
    expect(visibleStages(stages, { ...FULL_SCOPE, stages: ["b"] })).toEqual([{ id: "b" }]);
    expect(visibleStages(stages, FULL_SCOPE)).toEqual(stages);
  });
});

describe("the stored row", () => {
  it("reads a missing row as everything and keeps each id once", () => {
    expect(scopeFromRow(null)).toEqual(FULL_SCOPE);
    const scope = scopeFromRow({ contact_tables: ["a", "a", "b"], move_tables: null, pipeline_stages: [] });
    expect(scope).toEqual({ contactTables: ["a", "b"], moveTables: null, stages: [], ownContacts: false });
    expect(scopeFromRow(scopeToRow(scope))).toEqual(scope);
    expect(sameScope(scope, { ...scope, contactTables: ["b", "a"] })).toBe(true);
    expect(sameScope(scope, FULL_SCOPE)).toBe(false);
  });
});

describe("the plain-words overview", () => {
  it("says all, read only, only their own and some tables", () => {
    let value: AccessValue = setSectionMode(none, "milestones", "all");
    const contacts: PermissionGrants = { ...value.grants, contacts: ["view", "export"] };
    value = { grants: { ...contacts, tasks: ["view", "create"] }, scope: { ...FULL_SCOPE } };
    value = setSectionMode(value, "cold_calling", "all");
    value = { ...value, scope: { ...value.scope, contactTables: ["t-unreached"] } };
    const overview = accessOverview(value);
    const parts = Object.fromEntries(overview.seen.map((line) => [line.section, line.parts]));
    expect(parts.milestones).toEqual(["all"]);
    expect(parts.contacts).toEqual(["someTables", "readOnly"]);
    expect(parts.tasks).toEqual(["own"]);
    expect(parts.cold_calling).toEqual(["someTables"]);
    expect(overview.hidden).toContain("finance");
    expect(overview.hidden).toContain("company");
    expect(overview.hidden).not.toContain("integrations");
  });
});

describe("the analytics catalog", () => {
  it("names every section of the Rights editor", () => {
    expect([...RIGHTS_SECTIONS].sort()).toEqual([...GRANT_SECTIONS].sort());
  });
});

describe("which contacts they see (36.1)", () => {
  it("is all by default, also for a stored row from before 36.1", () => {
    expect(FULL_SCOPE.ownContacts).toBe(false);
    expect(scopeFromRow({ contact_tables: null, move_tables: null, pipeline_stages: null }).ownContacts).toBe(
      false,
    );
    expect(scopeFromRow(null)).toEqual(FULL_SCOPE);
  });

  it("stores and reads only their own, and it narrows Contacts and Cold Calling", () => {
    const scope = { ...FULL_SCOPE, ownContacts: true };
    expect(scopeToRow(scope).contacts_own).toBe(true);
    expect(scopeFromRow(scopeToRow(scope))).toEqual(scope);
    expect(sameScope(scope, FULL_SCOPE)).toBe(false);
    const value: AccessValue = { grants: everythingAccess().grants, scope };
    expect(sectionMode(value, "contacts")).toBe("selected");
    expect(sectionMode(value, "cold_calling")).toBe("selected");
    expect(sectionMode(value, "pipeline")).toBe("all");
    // "All" of the section drops it again.
    expect(setSectionMode(value, "contacts", "all").scope.ownContacts).toBe(false);
    const line = accessOverview(value).seen.find((item) => item.section === "contacts");
    expect(line?.parts).toContain("ownContacts");
  });

  it("templates never narrow it", () => {
    expect(templateAccess("coldCaller", tables).scope.ownContacts).toBe(false);
  });
});
