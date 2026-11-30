/**
 * What one chat message sends to the model (step 31.1), in one place for the
 * route and for scripts/ai-chat-replay.ts: the tools of what the message is
 * about, the context (situation, plans, notes, the earlier conversation's
 * summary), the history window, and the fit to the cap of one message after
 * the model is chosen (chat-cost.ts). No I/O: the route loads the parts.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { FormatSettings } from "@/lib/format";
import { estimateMessageUsd, fitStepsFor, fitToCap, type ContextCut } from "./chat-cost";
import { situationSections, type ChatTopics } from "./chat-context";
import { earlierConversationBlock, toModelMessages, type HistoryAttachment, type StoredMessage } from "./history";
import type { ModelChoice } from "./model-settings";
import { aiModelById, GRADY_MODELS, type GradyModel } from "./models";
import { situationBlock } from "./prompt";
import { describeSituation, type UserSituation } from "./situation";
import { pickToolGroups, selectTools } from "./tool-select";
import { modelToolOf } from "./tools/catalog";
import type { AnyTool } from "./tools/types";

/** The `more_tools` definition, about this long; counted in the estimate of a message. */
export const MORE_TOOLS_CHARS = 900;

export type ChatTurnInput = {
  message: string;
  /** The two user messages before it, newest first. */
  earlierUserTexts: string[];
  page?: string | null;
  topics: ChatTopics;
  /** Every tool the account may use in the active space. */
  allowedTools: AnyTool[];
  /** The catalog, for the groups of the tools used before. */
  catalog: readonly AnyTool[];
  /** Tools Grady used in the last answers of the conversation. */
  usedTools: string[];
  instructions: string;
  situation: UserSituation | null;
  settings: FormatSettings;
  locale: string;
  plans: string;
  notes: string;
  /** The message asks about what the notes hold (notesWanted): the cap cuts them last. */
  notesWanted: boolean;
  /** Answers to Grady's questions, the notes of an idea or a problem report, the read-only note. */
  extras: string;
  earlierSummary: string | null;
  /** The history window (history.ts), the message being sent last. */
  rows: StoredMessage[];
  /** The earlier documents go in full again (the user asks about them). */
  filesFull: boolean;
  /** Whether the message likely uses a tool (another round in the estimate). */
  toolRound: boolean;
  capUsd: number;
};

export type FitInfo = { cuts: number; downgraded: boolean; estimateUsd: number | null };

/** A file's text cut for the cap of one message: a third of it, at least 3,000 characters. */
export function shortenForCap(file: HistoryAttachment): HistoryAttachment {
  if (!file.text) return file;
  const keep = Math.max(3000, Math.floor(file.text.length / 3));
  return file.text.length <= keep ? file : { ...file, text: file.text.slice(0, keep), truncated: true };
}

/** Characters of the history as the model reads it (text blocks; images are counted apart). */
export function messagesLength(messages: readonly Anthropic.MessageParam[]): number {
  let total = 0;
  for (const message of messages) {
    if (typeof message.content === "string") total += message.content.length;
    else for (const block of message.content) total += "text" in block ? (block.text?.length ?? 0) : 0;
  }
  return total;
}

export function planChatTurn(input: ChatTurnInput) {
  const tools = selectTools(
    input.allowedTools,
    pickToolGroups({
      messages: [input.message, ...input.earlierUserTexts],
      page: input.page,
      usedTools: input.usedTools,
      catalog: input.catalog,
    }),
  );
  const images = input.rows.at(-1)?.attachments?.filter((file) => file.image).length ?? 0;

  /** The context with the cuts of the cap: the notes, the situation beyond today. */
  const buildContext = (cuts: ReadonlySet<ContextCut>) => {
    const sections = cuts.has("situation") ? new Set<never>() : situationSections(input.topics);
    const situation = input.situation
      ? describeSituation(input.situation, input.settings, sections)
      : "The user's data could not be loaded right now.";
    return (
      situationBlock(situation, input.locale) +
      `\n${input.plans}` +
      (input.notes && !cuts.has("notes") ? `\n${input.notes}` : "") +
      input.extras +
      earlierConversationBlock(input.earlierSummary)
    );
  };

  /** The history with the cuts of the cap: the last exchange only, a part of the files' text. */
  const buildMessages = (cuts: ReadonlySet<ContextCut>) => {
    let kept = input.rows;
    if (cuts.has("history")) kept = kept.slice(-3);
    if (cuts.has("files")) {
      kept = kept.map((row) =>
        row.attachments?.length ? { ...row, attachments: row.attachments.map(shortenForCap) } : row,
      );
    }
    return toModelMessages(kept, { fullFiles: input.filesFull && !cuts.has("files") });
  };

  const toolsChars = tools.length ? JSON.stringify(tools.map(modelToolOf)).length + MORE_TOOLS_CHARS : 0;
  const estimate = (cuts: ReadonlySet<ContextCut>, model: GradyModel) =>
    estimateMessageUsd(
      model,
      {
        toolsChars,
        fixedChars: input.instructions.length,
        contextChars: buildContext(cuts).length,
        messagesChars: messagesLength(buildMessages(cuts)),
        images,
      },
      { toolRound: input.toolRound && tools.length > 0 },
    );

  const fitted: FitInfo = { cuts: 0, downgraded: false, estimateUsd: null };
  /** After the model is chosen: the message fitted to the cap of one message. */
  const adjust = (choice: ModelChoice) => {
    const cheapest = GRADY_MODELS.haiku;
    const fit = fitToCap({
      capUsd: input.capUsd,
      model: choice.model.id,
      cheaper: choice.model.id === cheapest ? null : cheapest,
      estimate,
      steps: fitStepsFor(input.notesWanted),
    });
    const cuts = new Set(fit.cuts);
    fitted.cuts = fit.cuts.length;
    fitted.downgraded = fit.downgraded;
    fitted.estimateUsd = fit.estimateUsd;
    const model = fit.downgraded ? aiModelById(fit.model) : null;
    return {
      choice: model ? { model, routedFrom: choice.routedFrom ?? choice.model.id } : choice,
      context: buildContext(cuts),
      messages: buildMessages(cuts),
    };
  };

  const none = new Set<ContextCut>();
  return {
    tools,
    context: buildContext(none),
    messages: buildMessages(none),
    buildContext,
    buildMessages,
    estimate,
    adjust,
    fitted,
  };
}
