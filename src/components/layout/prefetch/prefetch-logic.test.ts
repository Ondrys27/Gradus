import { describe, expect, it } from "vitest";
import {
  addVisit,
  hrefOfSection,
  parseVisits,
  sectionOfHref,
  targetId,
  topSections,
  VISITS_CAP,
} from "./prefetch-logic";

describe("sectionOfHref", () => {
  it("knows the menu's sections by their address, queries and trailing slashes aside", () => {
    expect(sectionOfHref("/app")).toBe("dashboard");
    expect(sectionOfHref("/app/pipeline")).toBe("pipeline");
    expect(sectionOfHref("/app/pipeline/?deal=1")).toBe("pipeline");
    expect(sectionOfHref("/app/milniky/abc")).toBe("milestones");
    expect(sectionOfHref("/app/ukoly-crm#x")).toBe("tasks");
  });

  it("is null outside the menu", () => {
    expect(sectionOfHref("/app/nastaveni")).toBeNull();
    expect(sectionOfHref("/cenik")).toBeNull();
  });

  it("goes back from a section to its address", () => {
    expect(hrefOfSection("notes")).toBe("/app/poznamky");
  });
});

describe("visits", () => {
  it("counts and picks the two most visited, never the one on screen", () => {
    let visits = {};
    for (const key of ["pipeline", "pipeline", "notes", "contacts", "pipeline", "notes"] as const) {
      visits = addVisit(visits, key);
    }
    expect(topSections(visits, null)).toEqual(["pipeline", "notes"]);
    expect(topSections(visits, "pipeline")).toEqual(["notes", "contacts"]);
  });

  it("breaks a tie by the menu's order", () => {
    expect(topSections({ finance: 2, milestones: 2, notes: 1 }, null)).toEqual(["milestones", "finance"]);
  });

  it("halves the counts past the cap, so a new habit catches up", () => {
    let visits = addVisit({ pipeline: VISITS_CAP }, "notes");
    expect(visits.pipeline).toBe(VISITS_CAP / 2);
    expect(visits.notes).toBe(0);
    visits = addVisit(visits, "notes");
    expect(visits.notes).toBe(1);
  });

  it("reads only sane counts of known sections", () => {
    expect(parseVisits('{"pipeline":3,"nope":4,"notes":-1,"finance":"2"}')).toEqual({ pipeline: 3 });
    expect(parseVisits("not json")).toEqual({});
    expect(parseVisits("[1]")).toEqual({});
    expect(parseVisits(null)).toEqual({});
  });
});

describe("targetId", () => {
  it("names each thing to warm once", () => {
    expect(targetId({ kind: "section", key: "notes" })).toBe("section:notes");
    expect(targetId({ kind: "deal", id: "d1" })).toBe("deal:d1");
  });
});
