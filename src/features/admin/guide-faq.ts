import {
  GUIDE_ACTIONS,
  GUIDE_ANSWER_MAX,
  GUIDE_MAX_STEPS,
  GUIDE_SAY_MAX,
  guideModelAnswerSchema,
  type GuideAction,
  type GuideModelAnswer,
} from "@/features/tutorial/guide/plan";

/**
 * Administration → Product → What people ask (32.3), without React or the
 * database: the rows of the table, when a question says a place is unclear,
 * and the corrected answer as the form edits it and the guide serves it.
 */

export const GUIDE_FAQ_PAGE_SIZE = 50;
/** Asked this often in the period, a question marks a place of the app that is not clear. */
export const FREQUENT_QUESTION_MIN = 5;
export const FAQ_QUESTION_MAX = 200;

/** The kinds an administrator can give an answer (a business question for the chat is never in the FAQ). */
export const FAQ_KINDS = ["steps", "words", "noRight", "missing"] as const;
export type FaqKind = (typeof FAQ_KINDS)[number];

export type GuideFaqRow = {
  id: string;
  section: string;
  locale: string;
  question: string;
  editedQuestion: string | null;
  answer: GuideModelAnswer | null;
  editedAnswer: GuideModelAnswer | null;
  published: boolean;
  internalOnly: boolean;
  askedPeriod: number;
  cachedPeriod: number;
  asked: number;
  helpful: number;
  unhelpful: number;
  lastAskedAt: string;
  editedAt: string | null;
};

export function parseFaqAnswer(value: unknown): GuideModelAnswer | null {
  const parsed = guideModelAnswerSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function isFrequent(row: Pick<GuideFaqRow, "askedPeriod">): boolean {
  return row.askedPeriod >= FREQUENT_QUESTION_MIN;
}

/** The share of answers in the period that were free (cache, reworded question, the FAQ), 0–1. */
export function cachedShare(row: Pick<GuideFaqRow, "askedPeriod" | "cachedPeriod">): number {
  return row.askedPeriod > 0 ? row.cachedPeriod / row.askedPeriod : 0;
}

export type FaqStepDraft = { key: string; action: GuideAction; say: string };
export type FaqDraft = { question: string; kind: FaqKind; answer: string; steps: FaqStepDraft[] };

const toKind = (kind: GuideModelAnswer["kind"] | undefined): FaqKind =>
  kind === "no_right" || kind === "noRight" ? "noRight" : kind === "words" || kind === "missing" ? kind : "steps";

/** The form of an entry: the corrected version when there is one, else what Grady answered. */
export function draftOf(row: Pick<GuideFaqRow, "question" | "editedQuestion" | "answer" | "editedAnswer">): FaqDraft {
  const answer = row.editedAnswer ?? row.answer;
  return {
    question: row.editedQuestion ?? row.question,
    kind: toKind(answer?.kind),
    answer: answer?.answer ?? "",
    steps: (answer?.steps ?? []).map((step) => ({
      key: step.key,
      action: (GUIDE_ACTIONS as readonly string[]).includes(step.action) ? (step.action as GuideAction) : "highlight",
      say: step.say ?? "",
    })),
  };
}

export type DraftError = "question" | "answer" | "steps" | "stepKey" | "stepSay";

/**
 * The corrected answer from the form: a question of 1–200 characters, an
 * answer of 1–600, at most 10 steps on controls the catalog knows (`known`),
 * only for an answer with steps. The question is null when it did not change.
 */
export function answerFromDraft(
  draft: FaqDraft,
  original: Pick<GuideFaqRow, "question">,
  known: ReadonlySet<string>,
): { ok: true; question: string | null; answer: GuideModelAnswer } | { ok: false; error: DraftError } {
  const question = draft.question.replace(/\s+/g, " ").trim();
  if (question.length < 1 || question.length > FAQ_QUESTION_MAX) return { ok: false, error: "question" };
  const text = draft.answer.replace(/\s+/g, " ").trim();
  if (text.length < 1 || text.length > GUIDE_ANSWER_MAX) return { ok: false, error: "answer" };
  const steps = draft.kind === "steps" ? draft.steps : [];
  if (steps.length > GUIDE_MAX_STEPS) return { ok: false, error: "steps" };
  if (steps.some((step) => !known.has(step.key.trim()))) return { ok: false, error: "stepKey" };
  if (steps.some((step) => step.say.trim().length > GUIDE_SAY_MAX)) return { ok: false, error: "stepSay" };
  return {
    ok: true,
    question: question === original.question ? null : question,
    answer: {
      kind: draft.kind,
      answer: text,
      steps: steps.map((step) => ({
        key: step.key.trim(),
        action: step.action,
        ...(step.say.trim() ? { say: step.say.replace(/\s+/g, " ").trim() } : {}),
      })),
      unclear: false,
    },
  };
}
