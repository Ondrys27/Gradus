import type { GuideModelAnswer } from "@/features/tutorial/guide/plan";
import { normalizeQuestion } from "@/features/tutorial/guide/question";

/**
 * The help on the website (32.3), without React or the database: a
 * published question with its answer and steps as sentences, grouped by
 * section, searched without diacritics, and its schema.org FAQPage.
 */

export type PublicFaq = {
  id: string;
  /** A section of the guide, or "none" (asked outside a section). */
  section: string;
  question: string;
  answer: string;
  /** What to do, step by step, in words. */
  steps: string[];
};

/** The steps of an answer in words: what Grady says at each, else the control's name; unknown controls left out. */
export function faqStepTexts(answer: GuideModelAnswer, nameOf: (key: string) => string | null): string[] {
  if (answer.kind !== "steps") return [];
  return (answer.steps ?? []).flatMap((step) => {
    const said = step.say?.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
    if (said) return [said];
    const name = nameOf(step.key);
    return name ? [name] : [];
  });
}

/** The questions by section, in the order of the sections given (the rest after them). */
export function groupFaq(items: readonly PublicFaq[], order: readonly string[]): { section: string; items: PublicFaq[] }[] {
  const groups = new Map<string, PublicFaq[]>();
  for (const item of items) groups.set(item.section, [...(groups.get(item.section) ?? []), item]);
  const rank = (section: string) => {
    const index = order.indexOf(section);
    return index === -1 ? order.length : index;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([section, list]) => ({ section, items: list }));
}

/** Whether a question matches what is typed into the search: every word, without diacritics. */
export function faqMatches(item: PublicFaq, query: string): boolean {
  const words = normalizeQuestion(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const text = normalizeQuestion(`${item.question} ${item.answer} ${item.steps.join(" ")}`);
  return words.every((word) => text.includes(word));
}

/** schema.org FAQPage of the published questions (the answer with its steps as text). */
export function faqJsonLd(items: readonly PublicFaq[], url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: [item.answer, ...item.steps.map((step, index) => `${index + 1}. ${step}`)].join("\n"),
      },
    })),
  };
}
