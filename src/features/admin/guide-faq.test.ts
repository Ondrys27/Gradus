import { describe, expect, it } from "vitest";
import { answerFromDraft, cachedShare, draftOf, isFrequent, type GuideFaqRow } from "./guide-faq";

const row: GuideFaqRow = {
  id: "1",
  section: "pipeline",
  locale: "cs",
  question: "Jak přidám obchod?",
  editedQuestion: null,
  answer: {
    kind: "steps",
    answer: "Klikni na Nový obchod.",
    steps: [{ key: "pipeline-new-deal", action: "click", say: "Tady." }],
  },
  editedAnswer: null,
  published: false,
  internalOnly: false,
  askedPeriod: 6,
  cachedPeriod: 3,
  asked: 9,
  helpful: 2,
  unhelpful: 0,
  lastAskedAt: "2026-12-01T10:00:00Z",
  editedAt: null,
};
const KNOWN = new Set(["pipeline-new-deal", "deal-form-save"]);

describe("What people ask", () => {
  it("marks a question asked five times in the period as an unclear place", () => {
    expect(isFrequent(row)).toBe(true);
    expect(isFrequent({ askedPeriod: 4 })).toBe(false);
    expect(cachedShare(row)).toBe(0.5);
    expect(cachedShare({ askedPeriod: 0, cachedPeriod: 0 })).toBe(0);
  });

  it("edits the corrected version when there is one", () => {
    expect(draftOf(row)).toEqual({
      question: "Jak přidám obchod?",
      kind: "steps",
      answer: "Klikni na Nový obchod.",
      steps: [{ key: "pipeline-new-deal", action: "click", say: "Tady." }],
    });
    const edited = draftOf({ ...row, editedQuestion: "Jak založím obchod?", editedAnswer: { kind: "no_right", answer: "Nemáš." } });
    expect(edited).toMatchObject({ question: "Jak založím obchod?", kind: "noRight", steps: [] });
  });

  it("makes the corrected answer the guide serves", () => {
    const draft = { ...draftOf(row), answer: "  Klikni na   Nový obchod a vyplň název. " };
    draft.steps.push({ key: "deal-form-save", action: "click", say: "" });
    expect(answerFromDraft(draft, row, KNOWN)).toEqual({
      ok: true,
      question: null,
      answer: {
        kind: "steps",
        answer: "Klikni na Nový obchod a vyplň název.",
        steps: [
          { key: "pipeline-new-deal", action: "click", say: "Tady." },
          { key: "deal-form-save", action: "click" },
        ],
        unclear: false,
      },
    });
  });

  it("refuses what the guide could not serve", () => {
    const draft = draftOf(row);
    expect(answerFromDraft({ ...draft, question: " " }, row, KNOWN)).toEqual({ ok: false, error: "question" });
    expect(answerFromDraft({ ...draft, answer: "" }, row, KNOWN)).toEqual({ ok: false, error: "answer" });
    expect(
      answerFromDraft({ ...draft, steps: [{ key: "made-up", action: "click", say: "" }] }, row, KNOWN),
    ).toEqual({ ok: false, error: "stepKey" });
    // An answer in words drops the steps.
    const words = answerFromDraft({ ...draft, kind: "words", steps: [{ key: "made-up", action: "click", say: "" }] }, row, KNOWN);
    expect(words.ok && words.answer.steps).toEqual([]);
    expect(answerFromDraft({ ...draft, question: "Jak udělám obchod?" }, row, KNOWN)).toMatchObject({
      ok: true,
      question: "Jak udělám obchod?",
    });
  });
});
