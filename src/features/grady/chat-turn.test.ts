import { describe, expect, it, vi } from "vitest";
import { workspaceFor } from "@/features/account/workspace";
import type { FormatSettings } from "@/lib/format";
import type { StoredMessage } from "./history";

vi.mock("server-only", () => ({}));

const { GRADY_TOOLS } = await import("./tools/catalog");
const { toolsFor } = await import("./tools/access");
const { planChatTurn } = await import("./chat-turn");
const { chatTopics, notesWanted } = await import("./chat-context");
const { GRADY_PERSONA } = await import("./prompt");
const { aiModelById, GRADY_MODELS } = await import("./models");
const { NOTES_CONTEXT_MAX_CHARS } = await import("./notes-context");

const OWNER = "00000000-0000-4000-8000-000000000001";
const NOTES = `<user_notes>\nIdeal customer: E2E-KAVA-42 ${"x".repeat(NOTES_CONTEXT_MAX_CHARS - 60)}\n</user_notes>`;

/** The message of e2e 19 on Sonnet with the owner's tools and a full notes block (31.1 fix). */
function plan(message: string, wanted: boolean) {
  const turn = planChatTurn({
    message,
    earlierUserTexts: [],
    page: "/app/milniky/1",
    topics: chatTopics([message]),
    allowedTools: toolsFor(workspaceFor(OWNER, null), GRADY_TOOLS),
    catalog: GRADY_TOOLS,
    usedTools: [],
    instructions: GRADY_PERSONA,
    situation: null,
    settings: {} as FormatSettings,
    locale: "cs",
    plans: "",
    notes: NOTES,
    notesWanted: wanted,
    extras: "",
    earlierSummary: null,
    rows: [{ role: "user", content: message, createdAt: "2026-11-30T09:00:00Z" }] satisfies StoredMessage[],
    filesFull: false,
    toolRound: false,
    capUsd: 0.05,
  });
  const sonnet = aiModelById(GRADY_MODELS.sonnet);
  if (!sonnet) throw new Error("no sonnet");
  return turn.adjust({ model: sonnet, routedFrom: null });
}

describe("the cap of one message and the notes", () => {
  it("keeps the notes of a message that asks about them, on the cheaper model", () => {
    const message = "Pro koho je moje nabídka?";
    expect(notesWanted(message)).toBe(true);
    const adjusted = plan(message, true);
    expect(adjusted.context).toContain("E2E-KAVA-42");
    expect(adjusted.choice.model.id).toBe(GRADY_MODELS.haiku);
  });

  it("still cuts the notes first when the message does not need them", () => {
    const adjusted = plan("Pro koho je moje nabídka?", false);
    expect(adjusted.context).not.toContain("E2E-KAVA-42");
  });
});
