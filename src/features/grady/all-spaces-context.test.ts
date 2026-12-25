import { describe, expect, it } from "vitest";
import type { CrmTask } from "@/features/crm-tasks/types";
import { DEFAULT_FORMAT_SETTINGS, type FormatSettings } from "@/lib/format";
import type { SpaceTask } from "@/features/account/all-spaces/logic";
import { ALL_SPACES_NOTE, ALL_SPACES_ROWS, describeAllSpaces } from "./all-spaces-context";

const OWN = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const PRAGUE: FormatSettings = { ...DEFAULT_FORMAT_SETTINGS, timeZone: "Europe/Prague", weekStartsOn: 1 };
const NOW = new Date("2026-11-04T09:00:00Z");

function crm(space: string, id: string, title: string, dueAt: string): SpaceTask {
  const task = {
    id,
    title,
    due_at: dueAt,
    status: "open",
    created_at: "2026-11-01T08:00:00Z",
    completed_at: null,
    deal: null,
    contact: null,
  } as unknown as CrmTask;
  return { space, item: { kind: "crm", key: id, task } };
}

const companies = [
  { id: OWN, name: "Moje s.r.o.", role: "owner" as const, failed: false },
  { id: A, name: "Novák <b>Design</b>", role: "worker" as const, failed: false },
];

describe("describeAllSpaces", () => {
  it("lists each company's own tasks and events with the local time", () => {
    const block = describeAllSpaces({
      companies,
      tasks: [
        crm(A, "t1", "Zavolat Novákovi", "2026-11-03T09:00:00Z"),
        crm(OWN, "t2", "Poslat nabídku", "2026-11-04T14:00:00Z"),
      ],
      events: [
        {
          space: A,
          event: { id: "e1", title: "Porada", kind: "meeting", starts_at: "2026-11-05T09:00:00Z", ends_at: "2026-11-05T10:00:00Z", all_day: false, source: null, deal_id: null },
        },
      ],
      now: NOW,
      settings: PRAGUE,
    });
    expect(block).toContain("Local time now: 2026-11-04 10:00 (Europe/Prague)");
    expect(block).toContain('<company name="Moje s.r.o." role="own company">');
    expect(block).toContain('- [today] "Poslat nabídku" · due 2026-11-04 15:00 · sales task');
    expect(block).toContain('- [overdue] "Zavolat Novákovi"');
    expect(block).toContain('- 2026-11-05 10:00–11:00 "Porada"');
    // Names and titles are data: no markup of the user's reaches the prompt as markup.
    expect(block).not.toContain("<b>");
    // Each task under its own company.
    const own = block.slice(block.indexOf("Moje s.r.o."), block.indexOf("Novák"));
    expect(own).not.toContain("Zavolat");
  });

  it("says when a company could not be read and bounds long lists", () => {
    const many = Array.from({ length: ALL_SPACES_ROWS + 3 }, (_, index) =>
      crm(OWN, `t${index}`, `Task ${index}`, "2026-11-10T09:00:00Z"),
    );
    const block = describeAllSpaces({
      companies: [companies[0], { ...companies[1], failed: true }],
      tasks: many,
      events: [],
      now: NOW,
      settings: PRAGUE,
    });
    expect(block).toContain("(3 more tasks left out.)");
    expect(block).toContain("could not be read just now");
  });

  it("tells Grady to read only and to ask for the company first", () => {
    expect(ALL_SPACES_NOTE).toMatch(/only read/);
    expect(ALL_SPACES_NOTE).toMatch(/ask in which company/);
  });
});
