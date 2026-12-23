import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { workspaceFor } from "@/features/account/workspace";
import { waitsForConfirm } from "./types";

vi.mock("server-only", () => ({}));

const { GRADY_TOOLS, toolByName } = await import("./catalog");
const { mcpTools, OWN_TOOLS } = await import("@/features/mcp/tools");

/**
 * Phase 36 rule: every new action is an operation of the catalog (28.7), so
 * Grady and the connector (MCP) both have it with the same rights. Each
 * action of the phase names the operation that does it; the test fails when
 * one is missing in the catalog, in the tools a connected client gets, or in
 * docs/mcp.md and docs/grady-operace.md.
 */
const ACTIONS: Record<string, string> = {
  // 36.1 Contact owners and assigning
  "import contacts with an owner, people and a table": "import_contacts",
  "assign contacts to people": "assign_contacts",
  "take an assignment away": "assign_contacts",
  "change the owner of contacts": "assign_contacts",
  // 36.2 Sorting, filters and columns
  "list contacts sorted and filtered": "list_contacts",
  "search contacts sorted and filtered": "search_records",
  // 36.3 Price lists
  "list price lists": "list_price_lists",
  "read a price list": "get_price_list",
  "create, rename or archive a price list": "save_price_list",
  "add or change items of a price list": "save_price_list_items",
  "archive an item of a price list": "archive_price_list_item",
  // 36.4 Offers
  "create an offer from a deal": "create_offer",
  "change an offer (a new version once sent)": "update_offer",
  "send an offer by e-mail": "send_offer",
  "read an offer": "get_offer",
  "list offers": "list_offers",
  "an invoice from an offer": "offer_to_invoice",
};

/** The connector's own tools for the companies of the account (36.5). */
const OWN = ["whoami", "switch_space"];

const OWNER = "00000000-0000-4000-8000-000000000001";

describe("every new action of phase 36 is an operation for Grady and the connector", () => {
  const operations = [...new Set(Object.values(ACTIONS))];
  const listed = mcpTools(GRADY_TOOLS, workspaceFor(OWNER, null), "full", true).map(
    (tool) => tool.name,
  );
  const mcpDoc = readFileSync(path.resolve(__dirname, "../../../../docs/mcp.md"), "utf8");
  const gradyDoc = readFileSync(
    path.resolve(__dirname, "../../../../docs/grady-operace.md"),
    "utf8",
  );

  it.each(Object.entries(ACTIONS))("%s → %s", (_action, name) => {
    expect(toolByName(name)?.name, name).toBe(name);
  });

  it.each(operations)("%s is a tool of the connector and is documented", (name) => {
    expect(listed).toContain(name);
    expect(mcpDoc).toContain(`\`${name}\``);
    expect(gradyDoc).toContain(`\`${name}\``);
  });

  it("the connector lists and switches the companies of the account", () => {
    for (const name of OWN) {
      expect(OWN_TOOLS as readonly string[]).toContain(name);
      expect(listed).toContain(name);
    }
  });
});

describe("bulk changes of one call wait for Confirm (more than five records)", () => {
  it.each([
    [
      "import_contacts",
      { contacts: Array.from({ length: 6 }, (_, i) => ({ companyName: `F${i}` })) },
      true,
    ],
    ["import_contacts", { contacts: [{ companyName: "F" }] }, false],
    ["assign_contacts", { action: "assign", people: ["me"], filter: { unassigned: true } }, true],
    ["assign_contacts", { action: "assign", people: ["me"], contactIds: ["a", "b"] }, false],
    [
      "save_price_list_items",
      { priceListId: "x", items: Array.from({ length: 40 }, () => ({})) },
      true,
    ],
    ["save_price_list_items", { priceListId: "x", items: [{}, {}] }, false],
    ["send_offer", { offerId: "x" }, true],
    ["list_contacts", {}, false],
  ] as const)("%s %#", (name, input, expected) => {
    const tool = toolByName(name)!;
    expect(waitsForConfirm(tool, input)).toBe(expected);
  });
});
