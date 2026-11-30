/**
 * The cap of one chat message (step 31.1), before and during the call. Pure.
 *
 * Before the first call the route estimates what the message will cost from
 * the size of what it is about to send (tool definitions, persona, context,
 * history, files) on the chosen model, the prompt priced as a cache write
 * (the worst case of a call that caches) and a usual answer on top, plus one
 * more round when the message likely uses a tool. When that is over the cap
 * (AI and Grady → Chat, 0.05 USD by default), it cuts the context step by
 * step (fitToCap) and, when even that is not enough, moves to the cheaper
 * model. During the tools loop the rounds stop when the spent cost and the
 * next round would go over the cap: the last round answers without tools.
 */
import { CHARS_PER_TOKEN } from "./compare/estimate";
import { costUsd, type GradyModel } from "./models";

/** JSON schemas of tools are denser than text: 70,540 characters were 38,348 tokens (2026-11-30). */
export const TOOL_CHARS_PER_TOKEN = 1.8;
/** An image scaled to at most 1,092 px a side is at most about this many tokens. */
export const IMAGE_TOKENS = 1600;
/** What an answer usually writes (with a tool call or a short text), thinking included. */
export const EXPECTED_OUTPUT_TOKENS = 700;
/** What a further round writes and adds (a tool call and its result). */
export const ROUND_OUTPUT_TOKENS = 300;
export const ROUND_ADDED_TOKENS = 800;

export type PromptSize = {
  /** The tool definitions as JSON. */
  toolsChars: number;
  /** The cached instructions (persona and the owner's instructions). */
  fixedChars: number;
  /** The context after them: situation, notes, plans, earlier conversation. */
  contextChars: number;
  /** The history and the message, text of the files included. */
  messagesChars: number;
  images: number;
};

export function promptTokens(size: PromptSize): number {
  return (
    Math.ceil(size.toolsChars / TOOL_CHARS_PER_TOKEN) +
    Math.ceil((size.fixedChars + size.contextChars + size.messagesChars) / CHARS_PER_TOKEN) +
    size.images * IMAGE_TOKENS
  );
}

/**
 * The estimated cost of one message: the first call with its prompt priced
 * as a cache write and a usual answer, and one more round when a tool is
 * likely (the prompt read from the cache, a short answer).
 */
export function estimateMessageUsd(
  model: GradyModel,
  size: PromptSize,
  options: { toolRound?: boolean; outputTokens?: number } = {},
): number {
  const prompt = promptTokens(size);
  let usd = costUsd(model, {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: prompt,
    outputTokens: options.outputTokens ?? EXPECTED_OUTPUT_TOKENS,
  });
  if (options.toolRound) {
    usd += costUsd(model, {
      inputTokens: 0,
      cacheReadTokens: prompt,
      cacheWriteTokens: ROUND_ADDED_TOKENS,
      outputTokens: ROUND_OUTPUT_TOKENS,
    });
  }
  return usd;
}

/**
 * What can be cut, in this order: the notes, the history to the last
 * exchange, the situation beyond today, the files' text to a part. `model` =
 * answer on the cheaper model.
 */
export const FIT_STEPS = ["notes", "history", "model", "situation", "files"] as const;
export type FitStep = (typeof FIT_STEPS)[number];
export type ContextCut = Exclude<FitStep, "model">;

/**
 * The order for a message that asks about what the notes hold (notesWanted):
 * the notes go only as the last resort, after the history, the cheaper
 * model, the situation beyond today and the files' text, so Grady answers
 * from what the user wrote instead of asking for it again.
 */
export const FIT_STEPS_NOTES_WANTED: readonly FitStep[] = ["history", "model", "situation", "files", "notes"];

export function fitStepsFor(notesWanted: boolean): readonly FitStep[] {
  return notesWanted ? FIT_STEPS_NOTES_WANTED : FIT_STEPS;
}

export type FitResult = {
  model: GradyModel;
  cuts: ContextCut[];
  estimateUsd: number;
  /** Still over the cap after everything: the call goes on, as small as it can be. */
  over: boolean;
  /** The model was changed to fit. */
  downgraded: boolean;
};

/**
 * Cuts the message to the cap: tries it as it is, then adds the steps
 * (FIT_STEPS, or fitStepsFor() of the message) one by one (the cheaper model
 * only when there is one) until the estimate fits. `estimate` prices the
 * message with the cuts on a model.
 */
export function fitToCap(args: {
  capUsd: number;
  model: GradyModel;
  /** The cheaper model to move to, or null when the message already runs on the cheapest. */
  cheaper: GradyModel | null;
  estimate: (cuts: ReadonlySet<ContextCut>, model: GradyModel) => number;
  steps?: readonly FitStep[];
}): FitResult {
  const cuts = new Set<ContextCut>();
  let model = args.model;
  let estimateUsd = args.estimate(cuts, model);
  if (estimateUsd <= args.capUsd) return { model, cuts: [], estimateUsd, over: false, downgraded: false };
  for (const step of args.steps ?? FIT_STEPS) {
    if (step === "model") {
      if (!args.cheaper || args.cheaper === model) continue;
      model = args.cheaper;
    } else {
      cuts.add(step);
    }
    estimateUsd = args.estimate(cuts, model);
    if (estimateUsd <= args.capUsd) break;
  }
  return {
    model,
    cuts: [...cuts],
    estimateUsd,
    over: estimateUsd > args.capUsd,
    downgraded: model !== args.model,
  };
}

/**
 * During the tools loop: whether one more round with tools still fits the
 * message's cap after what the rounds so far cost. `promptTokens` is the
 * prompt of the last round (its tokens all count again, read from the cache).
 */
export function anotherRoundFits(args: {
  model: GradyModel;
  spentUsd: number;
  promptTokens: number;
  capUsd: number;
}): boolean {
  const next = costUsd(args.model, {
    inputTokens: 0,
    cacheReadTokens: args.promptTokens,
    cacheWriteTokens: ROUND_ADDED_TOKENS,
    outputTokens: ROUND_OUTPUT_TOKENS,
  });
  return args.spentUsd + next <= args.capUsd;
}
