import { describe, expect, it } from "vitest";
import {
  anotherRoundFits,
  estimateMessageUsd,
  FIT_STEPS,
  fitStepsFor,
  fitToCap,
  promptTokens,
  type ContextCut,
} from "./chat-cost";
import { GRADY_MODELS } from "./models";

const SONNET = GRADY_MODELS.sonnet;
const HAIKU = GRADY_MODELS.haiku;

/** Váša's message of 27. 11. before 31.1: the whole catalog, persona and context on Sonnet. */
const BEFORE = { toolsChars: 70_540, fixedChars: 12_767, contextChars: 9_000, messagesChars: 2_000, images: 0 };

describe("the estimate of one chat message (31.1)", () => {
  it("prices the catalog of every call as it was measured", () => {
    // 38,348 tokens of tools and 4,151 of persona were counted with count_tokens.
    expect(promptTokens({ ...BEFORE, contextChars: 0, messagesChars: 0, fixedChars: 0 })).toBeGreaterThan(38_000);
    // Written to the cache on Sonnet: about 0.11 USD, as ai_usage showed (0.1147).
    const usd = estimateMessageUsd(SONNET, BEFORE);
    expect(usd).toBeGreaterThan(0.1);
    expect(usd).toBeLessThan(0.16);
  });

  it("adds one more round when a tool is likely", () => {
    expect(estimateMessageUsd(HAIKU, BEFORE, { toolRound: true })).toBeGreaterThan(
      estimateMessageUsd(HAIKU, BEFORE),
    );
  });
});

describe("fitToCap", () => {
  const size = (cuts: ReadonlySet<ContextCut>) => ({
    toolsChars: 8_000,
    fixedChars: 12_767,
    contextChars: cuts.has("notes") ? 3_000 : 15_000,
    messagesChars: cuts.has("history") ? 2_000 : 20_000,
    images: 0,
  });

  it("keeps a message that fits as it is", () => {
    const fit = fitToCap({
      capUsd: 0.05,
      model: HAIKU,
      cheaper: null,
      estimate: (cuts, model) => estimateMessageUsd(model, size(cuts)),
    });
    expect(fit).toMatchObject({ model: HAIKU, cuts: [], over: false, downgraded: false });
  });

  it("cuts the context first, then moves to the cheaper model, and the cap holds", () => {
    const estimate = (cuts: ReadonlySet<ContextCut>, model: string) =>
      estimateMessageUsd(model as typeof SONNET, size(cuts), { toolRound: true });
    const loose = fitToCap({ capUsd: 0.07, model: SONNET, cheaper: HAIKU, estimate });
    expect(loose.cuts).toEqual(["notes"]);
    expect(loose.model).toBe(SONNET);
    expect(loose.estimateUsd).toBeLessThanOrEqual(0.07);

    const tight = fitToCap({ capUsd: 0.02, model: SONNET, cheaper: HAIKU, estimate });
    expect(tight.downgraded).toBe(true);
    expect(tight.model).toBe(HAIKU);
    expect(tight.cuts).toEqual(["notes", "history"]);
    expect(tight.estimateUsd).toBeLessThanOrEqual(0.02);
    expect(tight.over).toBe(false);
  });

  it("cuts the notes last for a message that asks about them", () => {
    expect(fitStepsFor(false)).toEqual(FIT_STEPS);
    expect(fitStepsFor(true)).toEqual(["history", "model", "situation", "files", "notes"]);

    const estimate = (cuts: ReadonlySet<ContextCut>, model: string) =>
      estimateMessageUsd(model as typeof SONNET, size(cuts), { toolRound: true });
    // Over the cap on Sonnet: the history and the cheaper model are enough, the notes stay.
    const wanted = fitToCap({ capUsd: 0.02, model: SONNET, cheaper: HAIKU, estimate, steps: fitStepsFor(true) });
    expect(wanted.cuts).toEqual(["history"]);
    expect(wanted.model).toBe(HAIKU);
    expect(wanted.over).toBe(false);
    // The same message that does not need them loses the notes first, as before.
    const other = fitToCap({ capUsd: 0.02, model: SONNET, cheaper: HAIKU, estimate, steps: fitStepsFor(false) });
    expect(other.cuts[0]).toBe("notes");

    // Only when nothing else is left do the notes go.
    const last = fitToCap({ capUsd: 0.000001, model: SONNET, cheaper: HAIKU, estimate: () => 1, steps: fitStepsFor(true) });
    expect(last.cuts).toEqual(["history", "situation", "files", "notes"]);
  });

  it("says when even the smallest message is over the cap", () => {
    const fit = fitToCap({ capUsd: 0.000001, model: SONNET, cheaper: HAIKU, estimate: () => 1 });
    expect(fit).toMatchObject({ over: true, model: HAIKU });
    expect(fit.cuts).toEqual(["notes", "history", "situation", "files"]);
  });
});

describe("anotherRoundFits", () => {
  it("stops the tool rounds before the message goes over its cap", () => {
    expect(anotherRoundFits({ model: HAIKU, spentUsd: 0.002, promptTokens: 12_000, capUsd: 0.05 })).toBe(true);
    expect(anotherRoundFits({ model: SONNET, spentUsd: 0.045, promptTokens: 40_000, capUsd: 0.05 })).toBe(false);
  });
});
