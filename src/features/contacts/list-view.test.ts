import { describe, expect, it } from "vitest";
import { contactFilterValue } from "./list-filter";
import { viewFromInput } from "./list-input";
import {
  columnDefs,
  combineGroups,
  dbColumn,
  EMPTY_VIEW,
  listGroups,
  nextSort,
  orderSpecs,
  parseListView,
  sanitizeView,
  writeListView,
  type ListView,
} from "./list-view";
import type { ContactField } from "./types";

const FIELD = "8f3e1c52-1c0a-4c5e-9d57-6a1d2f0b9a11";
const ctx = { userId: "11111111-1111-4111-8111-111111111111", timeZone: "Europe/Prague", now: new Date("2026-12-15T10:00:00Z") };

function field(over: Partial<ContactField>): ContactField {
  return {
    id: FIELD,
    table_id: "t",
    label: "Obor",
    type: "select",
    required: false,
    options: [{ key: "a", label: "A" }],
    default_value: null,
    depends_on_field_id: null,
    depends_on_value: null,
    position: 0,
    system_key: null,
    ...over,
  };
}

describe("the sort", () => {
  it("goes ascending, descending, none", () => {
    const first = nextSort(null, "city");
    expect(first).toEqual({ col: "city", dir: "asc" });
    const second = nextSort(first, "city");
    expect(second).toEqual({ col: "city", dir: "desc" });
    expect(nextSort(second, "city")).toBeNull();
    expect(nextSort(second, "name")).toEqual({ col: "name", dir: "asc" });
  });

  it("is the usual order without a column and puts empty values last", () => {
    expect(orderSpecs(null).map((spec) => spec.column)).toEqual(["last_contact_at", "created_at", "id"]);
    const specs = orderSpecs({ col: "lastContact", dir: "asc" });
    expect(specs[0]).toEqual({ column: "last_contact_at", ascending: true, nullsFirst: false });
    expect(orderSpecs({ col: `field.${FIELD}`, dir: "desc" })[0].column).toBe(`answers->>${FIELD}`);
  });

  it("knows only columns of the list", () => {
    expect(dbColumn("owner")).toBe("owner_name");
    expect(dbColumn("field.not-an-id")).toBeNull();
    expect(dbColumn("password")).toBeNull();
  });
});

describe("the address", () => {
  const view: ListView = {
    sort: { col: "city", dir: "desc" },
    conds: [
      { col: "city", op: "in", args: ["Brno", "Ústí, nad Labem"] },
      { col: "lastContact", op: "range", args: ["2026-01-01", ""] },
      { col: "name", op: "empty", args: [] },
    ],
    quick: ["mine", "stale"],
  };

  it("keeps what was set, commas and diacritics included", () => {
    const params = writeListView(new URLSearchParams("table=abc"), view);
    expect(params.get("table")).toBe("abc");
    expect(parseListView(new URLSearchParams(params.toString()))).toEqual(view);
  });

  it("replaces the old view and ignores what it does not know", () => {
    const next = writeListView(new URLSearchParams("sort=name.asc&f=city:in:Brno"), EMPTY_VIEW);
    expect(next.toString()).toBe("");
    const parsed = parseListView(
      new URLSearchParams("sort=evil.asc&f=hack:in:x&f=city:nope:x&f=city:contains:&quick=mine,bogus"),
    );
    expect(parsed).toEqual({ sort: null, conds: [], quick: ["mine"] });
  });

  it("drops conditions on columns the table does not have", () => {
    const defs = columnDefs([field({})]);
    const mixed: ListView = {
      sort: { col: "field.00000000-0000-4000-8000-000000000000", dir: "asc" },
      conds: [
        { col: `field.${FIELD}`, op: "in", args: ["a"] },
        { col: "field.00000000-0000-4000-8000-000000000000", op: "in", args: ["a"] },
        { col: "city", op: "range", args: ["2026-01-01", ""] },
      ],
      quick: [],
    };
    const clean = sanitizeView(mixed, defs);
    expect(clean.sort).toBeNull();
    expect(clean.conds).toEqual([{ col: `field.${FIELD}`, op: "in", args: ["a"] }]);
  });
});

describe("the database's filter", () => {
  it("is nothing for an empty view", () => {
    expect(combineGroups(listGroups(EMPTY_VIEW, ctx))).toBeNull();
  });

  it("matches words with the wildcards of LIKE as plain characters", () => {
    const [group] = listGroups(
      { ...EMPTY_VIEW, conds: [{ col: "city", op: "contains", args: ['5% "x"_a*'] }] },
      ctx,
    );
    expect(group).toBe('city.ilike."%5\\\\% \\"x\\"\\\\_a%"');
  });

  it("filters by a list of cities and by a field of the table", () => {
    const groups = listGroups(
      {
        ...EMPTY_VIEW,
        conds: [
          { col: "city", op: "in", args: ["Brno", "Praha"] },
          { col: `field.${FIELD}`, op: "in", args: ["a"] },
        ],
      },
      ctx,
    );
    expect(groups).toEqual(['city.in.("Brno","Praha")', `answers->>${FIELD}.in.("a")`]);
    expect(combineGroups(groups)).toBe(
      `and(or(city.in.("Brno","Praha")),or(answers->>${FIELD}.in.("a")))`,
    );
  });

  it("reads a date range in the user's zone, the end day included", () => {
    const [group] = listGroups(
      { ...EMPTY_VIEW, conds: [{ col: "created", op: "range", args: ["2026-12-01", "2026-12-31"] }] },
      ctx,
    );
    // Prague is UTC+1 in winter: the day starts at 23:00 UTC the evening before.
    expect(group).toBe(
      'and(created_at.gte."2026-11-30T23:00:00.000Z",created_at.lt."2026-12-31T23:00:00.000Z")',
    );
    const [answer] = listGroups(
      { ...EMPTY_VIEW, conds: [{ col: `field.${FIELD}`, op: "range", args: ["", "2026-12-31"] }] },
      ctx,
    );
    expect(answer).toBe(`answers->>${FIELD}.lt."2027-01-01"`);
  });

  it("knows the quick filters", () => {
    const groups = listGroups({ ...EMPTY_VIEW, quick: ["mine", "unassigned", "stale"] }, ctx);
    expect(groups[0]).toBe(`owner_id.eq.${ctx.userId},assignee_ids.cs.{${ctx.userId}}`);
    expect(groups[1]).toBe("assignee_ids.eq.{}");
    expect(groups[2]).toBe('last_contact_at.is.null,last_contact_at.lt."2026-11-15T10:00:00.000Z"');
  });

  it("holds the search, the account's own and the view together", () => {
    const value = contactFilterValue(
      { term: "novak", ownOf: ctx.userId, view: { ...EMPTY_VIEW, quick: ["unassigned"] } },
      ctx,
      ctx.now,
    );
    expect(value?.startsWith("and(or(search_name.ilike")).toBe(true);
    expect(value).toContain("or(assignee_ids.eq.{})");
    expect(contactFilterValue({ term: "" }, ctx)).toBeNull();
  });

  it("filters the owner by id", () => {
    const [group] = listGroups(
      { ...EMPTY_VIEW, conds: [{ col: "owner", op: "in", args: [ctx.userId] }] },
      ctx,
    );
    expect(group).toBe(`owner_id.in.("${ctx.userId}")`);
  });
});

describe("the request of a connected app", () => {
  const fields = [field({})];

  it("becomes the same view as the screen's", () => {
    const parsed = viewFromInput(
      {
        sort: { by: "lastContact", dir: "desc" },
        filters: [
          { field: "city", op: "in", values: ["Brno"] },
          { field: FIELD, op: "in", values: ["a"] },
        ],
        quick: ["stale", "stale"],
      },
      fields,
    );
    expect(parsed).toEqual({
      view: {
        sort: { col: "lastContact", dir: "desc" },
        conds: [
          { col: "city", op: "in", args: ["Brno"] },
          { col: `field.${FIELD}`, op: "in", args: ["a"] },
        ],
        quick: ["stale"],
      },
    });
  });

  it("says what is wrong instead of guessing", () => {
    expect(viewFromInput({ sort: { by: "salary" } }, fields)).toHaveProperty("error");
    expect(viewFromInput({ filters: [{ field: FIELD, op: "in", values: ["a"] }] }, [])).toHaveProperty("error");
    expect(viewFromInput({ filters: [{ field: "city", op: "range", from: "2026-01-01" }] }, [])).toHaveProperty("error");
    expect(viewFromInput({ filters: [{ field: "city", op: "contains" }] }, [])).toHaveProperty("error");
  });
});
