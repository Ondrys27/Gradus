import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { GRADY_TOOLS, modelToolOf } = await import("./tools/catalog");
const {
  CORE_TOOLS,
  MORE_TOOLS,
  missingGroups,
  moreToolsTool,
  pageGroups,
  pickToolGroups,
  requestedGroups,
  selectTools,
} = await import("./tool-select");

const names = (tools: readonly { name: string }[]) => tools.map((tool) => tool.name);
const chars = (tools: typeof GRADY_TOOLS) => JSON.stringify(tools.map(modelToolOf)).length;
const pick = (message: string, extra: Partial<Parameters<typeof pickToolGroups>[0]> = {}) =>
  selectTools(GRADY_TOOLS, pickToolGroups({ messages: [message], catalog: GRADY_TOOLS, ...extra }));

describe("the tools of one chat message (31.1)", () => {
  it("gives a greeting only the core and the lists, a fraction of the catalog", () => {
    const tools = pick("ahoj");
    for (const name of CORE_TOOLS) expect(names(tools)).toContain(name);
    expect(names(tools)).toContain("list_deals");
    expect(names(tools)).not.toContain("save_invoice_draft");
    expect(names(tools)).not.toContain("save_reward_rules");
    // The whole catalog was about 70,000 characters (38,000 tokens) in every call.
    expect(chars(tools)).toBeLessThan(chars(GRADY_TOOLS) * 0.2);
  });

  it("follows what the message names", () => {
    const deal = names(pick("Přesuň obchod Kavárna U Mostu do Vyhráno"));
    expect(deal).toContain("move_deal_stage");
    expect(deal).toContain("create_crm_task");
    expect(deal).not.toContain("issue_invoice");
    expect(deal).not.toContain("save_reward_rules");

    const invoice = names(pick("vystav fakturu za web"));
    expect(invoice).toContain("save_invoice_draft");
    expect(invoice).not.toContain("move_deal_stage");

    const note = names(pick("zapiš si to do poznámek"));
    expect(note).toContain("create_note");
  });

  it("adds the groups of the open section and of the tools used before", () => {
    expect(pageGroups("/app/finance?tab=month")).toEqual(["finance", "invoices"]);
    expect(pageGroups("/app/ukoly-crm/123")).toEqual(["tasks"]);
    expect(pageGroups("/app")).toEqual([]);
    expect(names(pick("a co dál?", { page: "/app/kalendar" }))).toContain("create_event");
    expect(names(pick("a ještě jeden", { usedTools: ["create_milestone"] }))).toContain("add_tasks");
  });

  it("keeps the earlier user messages' topics, so a follow-up has its tools", () => {
    const tools = selectTools(
      GRADY_TOOLS,
      pickToolGroups({ messages: ["a ten druhý taky", "založ úkol zavolat Novákovi"], catalog: GRADY_TOOLS }),
    );
    expect(names(tools)).toContain("create_crm_task");
  });

  it("is deterministic and keeps the catalog's order (the cached prefix stays the same)", () => {
    const one = names(pick("přidej úkol do milníku Web"));
    const two = names(pick("přidej úkol do milníku Web"));
    expect(one).toEqual(two);
    const order = names(GRADY_TOOLS);
    expect(one).toEqual(order.filter((name) => one.includes(name)));
  });

  it("offers more_tools with only the groups the message did not get", () => {
    const offered = pick("ahoj");
    const missing = missingGroups(GRADY_TOOLS, offered);
    expect(missing).toContain("invoices");
    expect(missing).toContain("notes");
    const tool = moreToolsTool(missing);
    expect(tool.name).toBe(MORE_TOOLS);
    expect(tool.input_schema.properties.groups.items.enum).toEqual(missing);
    expect(missingGroups(GRADY_TOOLS, GRADY_TOOLS)).toEqual([]);
    expect(requestedGroups({ groups: ["notes", "nonsense", 3] })).toEqual(["notes"]);
    expect(requestedGroups(null)).toEqual([]);
  });
});
