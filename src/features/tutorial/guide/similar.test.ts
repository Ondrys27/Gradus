import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bestMatch, questionConcepts, questionSimilarity, scrubQuestion, SIMILAR_THRESHOLD } from "./similar";

/**
 * The same question in other words (32.3): each pair is a question asked
 * first and how somebody else asked it later (tests/fixtures/guide/reworded.json);
 * the later one must find the first. The guide's call test
 * (guide-answer.test.ts) checks that no model is called for them.
 */
const REWORDED = (
  JSON.parse(
    readFileSync(path.resolve(__dirname, "../../../../tests/fixtures/guide/reworded.json"), "utf8"),
  ) as { asked: string; again: string }[]
).map(({ asked, again }) => [asked, again] as const);

/** Different questions that look alike: they must never share an answer. */
const DIFFERENT: ReadonlyArray<readonly [string, string]> = [
  ["Jak přidám úkol?", "Jak smažu úkol?"],
  ["Jak přidám úkol?", "Jak přidám úkol k obchodu?"],
  ["Jak exportuji faktury?", "Jak exportuji kontakty?"],
  ["Jak pozvu pracovníka?", "Jak odstraním pracovníka?"],
  ["How do I add a task?", "How do I add a deal?"],
  ["Jak změním heslo?", "Jak změním vzhled?"],
];

describe("the same question in other words", () => {
  it("matches every reworded question of the sample", () => {
    const missed = REWORDED.filter(([asked, again]) => questionSimilarity(asked, again) < SIMILAR_THRESHOLD);
    expect(missed).toEqual([]);
  });

  it("never matches questions that only look alike", () => {
    const matched = DIFFERENT.filter(([a, b]) => questionSimilarity(a, b) >= SIMILAR_THRESHOLD);
    expect(matched).toEqual([]);
  });

  it("reads concepts in both languages and skips filler", () => {
    expect(questionConcepts("Kde prosím založím nový úkol v aplikaci?")).toEqual(["add", "task"]);
    expect(questionConcepts("How can I create a new task?")).toEqual(["add", "task"]);
    expect(questionSimilarity("jak?", "kde?")).toBe(0);
    expect(questionSimilarity("Jak pridam ukol", "  JAK přidám úkol? ")).toBe(1);
  });

  it("picks the most alike candidate over the threshold", () => {
    const candidates = [
      { id: "delete", question: "jak smazu ukol" },
      { id: "add", question: "jak pridam ukol" },
      { id: "deal", question: "jak pridam ukol k obchodu" },
    ];
    expect(bestMatch("Kde založím nový úkol?", candidates)?.item.id).toBe("add");
    expect(bestMatch("Jak zaplatím fakturu?", candidates)).toBeNull();
  });
});

describe("scrubQuestion", () => {
  it("removes names, numbers, e-mails and quoted text before a question is kept", () => {
    expect(scrubQuestion("Jak pošlu fakturu Honzovi Novákovi na jan@firma.cz?")).toBe("Jak pošlu fakturu … na …");
    expect(scrubQuestion("Jak přesunu obchod „Kavárna U Lípy“ za 12 500 Kč?")).toBe("Jak přesunu obchod … za … Kč?");
    expect(scrubQuestion("Kde najdu Petru v týmu? Jak jí dám úkol?")).toBe("Kde najdu … v týmu? Jak jí dám úkol?");
  });

  it("keeps the words of the app and abbreviations", () => {
    const keep = new Set(["pipeline", "cold", "calling", "milniky"]);
    expect(scrubQuestion("Jak přidám kontakt do Cold Callingu z Pipeline?", keep)).toBe(
      "Jak přidám kontakt do Cold Callingu z Pipeline?",
    );
    expect(scrubQuestion("Jak exportuji CSV do Excelu?")).toBe("Jak exportuji CSV do Excelu?");
  });
});
