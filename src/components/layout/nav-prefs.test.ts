import { describe, expect, it } from "vitest";
import { navItems, navItemsFor, workerOnlyItems, bottomNavKeys } from "./nav-items";
import {
  addDivider,
  BOTTOM_BAR_SLOTS,
  bottomBarKeys,
  compactNavPrefs,
  customEntries,
  divider,
  EMPTY_NAV_PREFS,
  flattenNavGroups,
  groupNavItems,
  isDefaultNavPrefs,
  MAX_PINNED,
  moveGroup,
  moveNavItem,
  NAV_DEFAULT_ORDER,
  NAV_GROUP_OF,
  navEditorGroups,
  parseNavPrefs,
  removeDivider,
  renameDivider,
  renameGroup,
  reorderInGroup,
  setCustomEntries,
  setNavMode,
  toggleHidden,
  togglePinned,
} from "./nav-prefs";

const all = [...navItems, ...workerOnlyItems];

describe("menu groups", () => {
  it("gives every section a home and a default place", () => {
    for (const item of all) {
      expect(NAV_GROUP_OF[item.key]).toBeDefined();
      expect(NAV_DEFAULT_ORDER).toContain(item.key);
    }
    expect(NAV_DEFAULT_ORDER).toHaveLength(all.length);
  });

  it("draws the owner's menu as four groups in the order of a day", () => {
    const groups = groupNavItems(navItems, EMPTY_NAV_PREFS);
    expect(groups.map((group) => group.key)).toEqual(["today", "sales", "business", "company"]);
    expect(groups[0]!.items.map((item) => item.key)).toEqual(["dashboard", "tasks", "calendar"]);
    expect(groups[1]!.items.map((item) => item.key)).toEqual([
      "contacts",
      "coldCalling",
      "pipeline",
      "scheduler",
    ]);
    expect(groups[2]!.items.map((item) => item.key)).toEqual(["milestones", "notes", "finance"]);
    expect(groups[3]!.items.map((item) => item.key)).toEqual(["workers", "messages"]);
    // Nothing is lost between the groups.
    expect(flattenNavGroups(groups)).toHaveLength(navItems.length);
  });

  it("drops a group a worker has nothing in", () => {
    const worker = navItemsFor({ permissions: { pipeline: { view: true, edit: false } } });
    const groups = groupNavItems(worker, EMPTY_NAV_PREFS);
    expect(groups.map((group) => group.key)).toEqual(["today", "sales", "business", "company"]);
    expect(groups.find((group) => group.key === "sales")!.items.map((item) => item.key)).toEqual([
      "pipeline",
    ]);
    const caller = navItemsFor({ permissions: {}, company: false });
    expect(groupNavItems(caller, EMPTY_NAV_PREFS).map((group) => group.key)).toEqual([
      "today",
      "business",
      "company",
    ]);
  });
});

describe("the person's own menu", () => {
  it("reads only known sections and never hides the dashboard", () => {
    expect(parseNavPrefs(null)).toEqual(EMPTY_NAV_PREFS);
    expect(parseNavPrefs("x")).toEqual(EMPTY_NAV_PREFS);
    expect(
      parseNavPrefs({ pinned: ["pipeline", "nope", "pipeline", 3], hidden: ["dashboard", "finance"], order: ["notes"] }),
    ).toEqual({ ...EMPTY_NAV_PREFS, pinned: ["pipeline"], hidden: ["finance"], order: ["notes"] });
    expect(parseNavPrefs({ pinned: NAV_DEFAULT_ORDER }).pinned).toHaveLength(MAX_PINNED);
    expect(isDefaultNavPrefs(parseNavPrefs({}))).toBe(true);
  });

  it("puts pinned sections first, in the person's order, and leaves hidden ones out", () => {
    const prefs = parseNavPrefs({ pinned: ["pipeline", "notes"], hidden: ["scheduler"] });
    const groups = groupNavItems(navItems, prefs);
    expect(groups[0]).toEqual({
      key: "pinned",
      home: null,
      label: null,
      items: [navItems.find((i) => i.key === "pipeline"), navItems.find((i) => i.key === "notes")],
    });
    const keys = flattenNavGroups(groups).map((item) => item.key);
    expect(keys).not.toContain("scheduler");
    expect(keys.filter((key) => key === "pipeline")).toHaveLength(1);
    expect(keys).toHaveLength(navItems.length - 1);
  });

  it("ignores a pinned or hidden section the account cannot open", () => {
    const worker = navItemsFor({ permissions: {} });
    const prefs = parseNavPrefs({ pinned: ["finance"], hidden: ["pipeline"] });
    const keys = flattenNavGroups(groupNavItems(worker, prefs)).map((item) => item.key);
    expect(keys).toEqual(["dashboard", "tasks", "notes", "workers", "messages", "myRewards"]);
  });

  it("reorders within a group without touching the others", () => {
    const today = ["dashboard", "tasks", "calendar"] as const;
    const moved = moveNavItem(EMPTY_NAV_PREFS, [...today], "calendar", -1);
    expect(moved.order).toEqual(["dashboard", "calendar", "tasks"]);
    const groups = groupNavItems(navItems, moved);
    expect(groups[0]!.items.map((item) => item.key)).toEqual(["dashboard", "calendar", "tasks"]);
    expect(groups[1]!.items.map((item) => item.key)).toEqual([
      "contacts",
      "coldCalling",
      "pipeline",
      "scheduler",
    ]);
    // Past the edge nothing happens; the same object comes back.
    expect(moveNavItem(moved, [...today], "dashboard", -1)).toBe(moved);
    // Pinned sections reorder among themselves.
    const pinned = parseNavPrefs({ pinned: ["notes", "pipeline"] });
    expect(moveNavItem(pinned, ["notes", "pipeline"], "pipeline", -1).pinned).toEqual(["pipeline", "notes"]);
  });

  it("pins up to the limit and unhides what it pins; hiding unpins", () => {
    let prefs = EMPTY_NAV_PREFS;
    for (const key of ["pipeline", "contacts", "notes", "finance", "calendar", "tasks"] as const) {
      prefs = togglePinned(prefs, key);
    }
    expect(prefs.pinned).toHaveLength(MAX_PINNED);
    expect(prefs.pinned).not.toContain("tasks");
    prefs = togglePinned(prefs, "pipeline");
    expect(prefs.pinned).not.toContain("pipeline");
    prefs = toggleHidden(prefs, "contacts");
    expect(prefs.hidden).toEqual(["contacts"]);
    expect(prefs.pinned).not.toContain("contacts");
    prefs = togglePinned(prefs, "contacts");
    expect(prefs.hidden).toEqual([]);
    expect(toggleHidden(prefs, "dashboard")).toBe(prefs);
  });

  it("fills the phone bar with pins first, the dashboard always, hidden sections never", () => {
    const available = navItems.map((item) => item.key);
    expect(BOTTOM_BAR_SLOTS).toBe(4);
    expect(bottomBarKeys(bottomNavKeys, EMPTY_NAV_PREFS, available)).toEqual(bottomNavKeys.slice(0, 4));
    const prefs = parseNavPrefs({ pinned: ["finance", "notes"], hidden: ["messages"] });
    expect(bottomBarKeys(bottomNavKeys, prefs, available)).toEqual([
      "dashboard",
      "finance",
      "notes",
      "milestones",
    ]);
    // A worker's defaults, with a section they cannot open skipped.
    expect(bottomBarKeys(["dashboard", "tasks", "messages", "myRewards"], parseNavPrefs({ pinned: ["finance"] }), ["dashboard", "tasks", "messages", "myRewards"])).toEqual([
      "dashboard",
      "tasks",
      "messages",
      "myRewards",
    ]);
  });

  it("lets the editor see hidden sections in their groups", () => {
    const prefs = parseNavPrefs({ hidden: ["finance"] });
    const keys = flattenNavGroups(navEditorGroups(navItems, prefs)).map((item) => item.key);
    expect(keys).toContain("finance");
  });
});

describe("the person's own order (32.2)", () => {
  const keysOf = (prefs: Parameters<typeof groupNavItems>[1]) =>
    flattenNavGroups(groupNavItems(navItems, prefs)).map((item) => item.key);

  it("reads the mode, the groups' order and names and the custom list; drops what it does not know", () => {
    const prefs = parseNavPrefs({
      mode: "custom",
      groupOrder: ["company", "nope", "today", "company"],
      groupNames: { today: "  Every   day ", sales: "", pinned: "x", other: "y" },
      custom: ["pipeline", "|Daily", "pipeline", "nope", "|   ", "notes", 7],
    });
    expect(prefs.mode).toBe("custom");
    expect(prefs.groupOrder).toEqual(["company", "today"]);
    expect(prefs.groupNames).toEqual({ today: "Every day" });
    expect(prefs.custom).toEqual(["pipeline", "|Daily", "notes"]);
    expect(parseNavPrefs({ mode: "weird" }).mode).toBe("groups");
    expect(isDefaultNavPrefs(parseNavPrefs({ mode: "groups", custom: [] }))).toBe(true);
    expect(isDefaultNavPrefs(parseNavPrefs({ mode: "custom" }))).toBe(false);
    // Long names are cut, never refused.
    expect(parseNavPrefs({ groupNames: { sales: "x".repeat(60) } }).groupNames.sales).toHaveLength(24);
  });

  it("stores only what differs from the default, so a grouped menu keeps the keys of 30.9", () => {
    expect(compactNavPrefs(EMPTY_NAV_PREFS)).toEqual({});
    expect(compactNavPrefs(parseNavPrefs({ pinned: ["notes"], hidden: ["finance"] }))).toEqual({
      pinned: ["notes"],
      hidden: ["finance"],
    });
    const custom = setCustomEntries(renameGroup(EMPTY_NAV_PREFS, "today", "Now"), ["dashboard", "|Later"]);
    expect(compactNavPrefs(custom)).toEqual({
      mode: "custom",
      groupNames: { today: "Now" },
      custom: ["dashboard", "|Later"],
    });
    expect(parseNavPrefs(compactNavPrefs(custom))).toEqual(custom);
  });

  it("reorders and renames the groups, pinned ones stay first", () => {
    let prefs = moveGroup(EMPTY_NAV_PREFS, "company", -1);
    prefs = moveGroup(prefs, "company", -1);
    prefs = renameGroup(prefs, "company", "My team");
    const groups = groupNavItems(navItems, prefs);
    expect(groups.map((group) => group.key)).toEqual(["today", "company", "sales", "business"]);
    expect(groups[1]!.label).toBe("My team");
    expect(groups[0]!.label).toBeNull();
    expect(groups[0]!.home).toBe("today");
    // An empty name brings the group's own back; the edge stops a move.
    expect(renameGroup(prefs, "company", "   ").groupNames).toEqual({});
    expect(moveGroup(prefs, "today", -1)).toBe(prefs);
    const pinned = togglePinned(prefs, "finance");
    expect(groupNavItems(navItems, pinned)[0]!.key).toBe("pinned");
  });

  it("starts the custom list from the grouped menu, flat, and draws it as one group", () => {
    const prefs = setNavMode(parseNavPrefs({ pinned: ["pipeline"], hidden: ["scheduler"] }), "custom", navItems);
    expect(prefs.mode).toBe("custom");
    expect(prefs.custom[0]).toBe("pipeline");
    expect(prefs.custom).toHaveLength(navItems.length);
    const groups = groupNavItems(navItems, prefs);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.label).toBeNull();
    expect(keysOf(prefs)).not.toContain("scheduler");
    // Back to groups and forth again keeps the list.
    const back = setNavMode(prefs, "groups", navItems);
    expect(back.custom).toEqual(prefs.custom);
    expect(setNavMode(back, "custom", navItems).custom).toEqual(prefs.custom);
  });

  it("puts the sections where they were dragged; a section not listed comes last", () => {
    const prefs = setCustomEntries(EMPTY_NAV_PREFS, ["dashboard", "tasks", "milestones", "pipeline", "messages"]);
    const keys = keysOf(prefs);
    expect(keys.slice(0, 5)).toEqual(["dashboard", "tasks", "milestones", "pipeline", "messages"]);
    expect(keys).toHaveLength(navItems.length);
    // A worker without most sections: their list is only what they have.
    const worker = navItemsFor({ permissions: { pipeline: { view: true, edit: false } } });
    const entries = customEntries(worker, prefs);
    expect(entries).toEqual(["dashboard", "tasks", "pipeline", "messages", "notes", "workers", "myRewards"]);
    // The phone bar takes the first four visible.
    expect(bottomBarKeys(bottomNavKeys, toggleHidden(prefs, "tasks"), navItems.map((item) => item.key))).toEqual([
      "dashboard",
      "milestones",
      "pipeline",
      "messages",
    ]);
  });

  it("cuts the list at dividers, each a group of its own name; empty segments are not drawn", () => {
    let prefs = setCustomEntries(EMPTY_NAV_PREFS, ["dashboard", "tasks"]);
    prefs = addDivider(prefs, navItems, "Sometimes", 2);
    prefs = addDivider(prefs, navItems, "Never");
    expect(prefs.custom[2]).toBe(divider("Sometimes"));
    expect(prefs.custom.at(-1)).toBe(divider("Never"));
    const groups = groupNavItems(navItems, prefs);
    expect(groups.map((group) => group.label)).toEqual([null, "Sometimes"]);
    expect(groups[0]!.items.map((item) => item.key)).toEqual(["dashboard", "tasks"]);
    expect(flattenNavGroups(groups)).toHaveLength(navItems.length);
    // Renamed, emptied (= removed), removed.
    const renamed = renameDivider(prefs, navItems, 2, " Later ");
    expect(groupNavItems(navItems, renamed)[1]!.label).toBe("Later");
    expect(renameDivider(prefs, navItems, 2, "").custom).not.toContain(divider("Sometimes"));
    expect(renameDivider(prefs, navItems, 0, "x")).toBe(prefs);
    const removed = removeDivider(prefs, navItems, 2);
    expect(groupNavItems(navItems, removed)).toHaveLength(1);
  });

  it("writes a dragged group order exactly", () => {
    const prefs = reorderInGroup(EMPTY_NAV_PREFS, ["calendar", "dashboard", "tasks"]);
    expect(groupNavItems(navItems, prefs)[0]!.items.map((item) => item.key)).toEqual([
      "calendar",
      "dashboard",
      "tasks",
    ]);
    const pinned = reorderInGroup(parseNavPrefs({ pinned: ["notes", "pipeline"] }), ["pipeline", "notes"]);
    expect(pinned.pinned).toEqual(["pipeline", "notes"]);
  });

  it("keeps every section findable by its key after any rearrangement (guides, tutorial)", () => {
    const arrangements = [
      parseNavPrefs({ pinned: ["finance"], order: ["calendar", "dashboard"], groupOrder: ["company"] }),
      setCustomEntries(EMPTY_NAV_PREFS, ["|Top", "messages", "|Rest", "dashboard"]),
      parseNavPrefs({ mode: "custom", custom: NAV_DEFAULT_ORDER.slice().reverse() }),
    ];
    for (const prefs of arrangements) {
      const keys = keysOf(prefs);
      expect(new Set(keys).size).toBe(navItems.length);
      for (const item of navItems) expect(keys).toContain(item.key);
    }
  });
});
