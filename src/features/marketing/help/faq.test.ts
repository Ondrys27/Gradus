import { describe, expect, it } from "vitest";
import { faqJsonLd, faqMatches, faqStepTexts, groupFaq, type PublicFaq } from "./faq";

const item = (patch: Partial<PublicFaq>): PublicFaq => ({
  id: "1",
  section: "pipeline",
  question: "Jak přidám obchod?",
  answer: "Klikni na Nový obchod.",
  steps: [],
  ...patch,
});

describe("the help on the website", () => {
  it("says the steps in words, Grady's sentence first", () => {
    const steps = faqStepTexts(
      {
        kind: "steps",
        answer: "x",
        steps: [
          { key: "pipeline-new-deal", action: "click", say: "Klikni na **Nový obchod**." },
          { key: "deal-form-save", action: "click" },
          { key: "unknown", action: "click" },
        ],
      },
      (key) => (key === "deal-form-save" ? "Uložit" : null),
    );
    expect(steps).toEqual(["Klikni na Nový obchod.", "Uložit"]);
    expect(faqStepTexts({ kind: "words", answer: "x", steps: [{ key: "a", action: "go", say: "y" }] }, () => null)).toEqual([]);
  });

  it("groups by section in the app's order", () => {
    const groups = groupFaq(
      [item({ id: "a", section: "notes" }), item({ id: "b", section: "pipeline" }), item({ id: "c", section: "none" })],
      ["pipeline", "notes"],
    );
    expect(groups.map((group) => group.section)).toEqual(["pipeline", "notes", "none"]);
  });

  it("searches every word without diacritics", () => {
    expect(faqMatches(item({}), "prida obchod")).toBe(true);
    expect(faqMatches(item({}), "nový")).toBe(true);
    expect(faqMatches(item({}), "faktura")).toBe(false);
    expect(faqMatches(item({}), "  ")).toBe(true);
  });

  it("makes a FAQPage for search engines", () => {
    const json = faqJsonLd([item({ steps: ["Otevři Pipeline.", "Klikni na Nový obchod."] })], "https://gradus.app/napoveda");
    expect(json).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "Jak přidám obchod?",
          acceptedAnswer: { "@type": "Answer", text: "Klikni na Nový obchod.\n1. Otevři Pipeline.\n2. Klikni na Nový obchod." },
        },
      ],
    });
  });
});
