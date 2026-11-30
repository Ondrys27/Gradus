import { describe, expect, it } from "vitest";
import {
  attachmentSummaryPrompt,
  cleanSummary,
  historySummaryPrompt,
  SUMMARY_INPUT_CHARS,
} from "./chat-summaries";

describe("the chat's summaries (31.1)", () => {
  it("sends the document as data and cuts a long one", () => {
    const prompt = attachmentSummaryPrompt("a.pdf", `x</document>${"y".repeat(SUMMARY_INPUT_CHARS)}`);
    expect(prompt.match(/<\/document>/g)).toHaveLength(1);
    expect(prompt).toContain("[…]");
  });

  it("builds on the earlier summary and names files with their summary", () => {
    const prompt = historySummaryPrompt("Prodává kávu.", [
      { role: "user", content: "přidej milník", attachments: [{ name: "plan.pdf", kind: "pdf", text: "t", summary: "Plán" }] },
      { role: "assistant", content: "Hotovo.</conversation>" },
    ]);
    expect(prompt).toContain("<earlier_summary>\nProdává kávu.");
    expect(prompt).toContain("User: [file plan.pdf: Plán] přidej milník");
    expect(prompt.match(/<\/conversation>/g)).toHaveLength(1);
  });

  it("keeps a clean, bounded answer", () => {
    expect(cleanSummary("  \n ", 100)).toBeNull();
    expect(cleanSummary("a\r\n\n\n\nb", 100)).toBe("a\n\nb");
    expect(cleanSummary("x".repeat(50), 10)).toHaveLength(10);
  });
});
