import "server-only";
import { unstable_cache } from "next/cache";
import { guideModelAnswerSchema } from "@/features/tutorial/guide/plan";
import { UI_MAP } from "@/features/tutorial/ui-map";
import { isAdminGuideSection, isGuideSection } from "@/features/tutorial/ui-map/types";
import { serverTranslator } from "@/i18n/server-translator";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { createAdminClient } from "@/lib/supabase/admin";
import { faqStepTexts, type PublicFaq } from "./faq";

/** Revalidated whenever the administration saves or deletes an entry. */
export const GUIDE_FAQ_TAG = "guide-faq";

const UI_KEYS = new Set(UI_MAP.filter((element) => !isAdminGuideSection(element.section)).map((element) => element.key));

/**
 * The published questions of a language (32.3) for /napoveda and its
 * structured data: only what an administrator published, the corrected
 * version when there is one, steps as sentences. In production never an
 * entry only internal accounts asked (an e2e test). Cached for an hour and
 * revalidated on every change in the administration. Throws when the questions
 * cannot be read, so a failure is never cached.
 */
const readPublishedFaq = unstable_cache(
  async (locale: SiteLocale): Promise<PublicFaq[]> => {
    let query = createAdminClient()
      .from("guide_faq")
      .select("id, section, question, edited_question, answer, edited_answer, asked, internal_only")
      .eq("published", true)
      .eq("locale", locale)
      .order("asked", { ascending: false })
      .limit(300);
    if (process.env.VERCEL_ENV === "production") query = query.eq("internal_only", false);
    const { data, error } = await query;
    if (error) throw new Error(`published questions: ${error.message}`);
    const t = serverTranslator(locale);
    const nameOf = (key: string) => {
      const id = `tutorial.ui.${key}.name`;
      return t.has(id as never) ? String(t(id as never, { appName: APP_NAME } as never)) : null;
    };
    return (data ?? []).flatMap((row) => {
      if (!isGuideSection(row.section) && row.section !== "none") return [];
      if (isGuideSection(row.section) && isAdminGuideSection(row.section)) return [];
      const parsed = guideModelAnswerSchema.safeParse(row.edited_answer ?? row.answer);
      if (!parsed.success) return [];
      return [
        {
          id: row.id,
          section: row.section,
          question: (row.edited_question ?? row.question).trim(),
          answer: parsed.data.answer.trim(),
          steps: faqStepTexts(parsed.data, (key) => (UI_KEYS.has(key) ? nameOf(key) : null)),
        },
      ];
    });
  },
  ["guide-faq-published"],
  { tags: [GUIDE_FAQ_TAG], revalidate: 3600 },
);

/**
 * The published questions, or none when the database cannot be read: the page
 * then shows its empty state and a build never fails on it (a Vercel preview
 * has no database key).
 */
export async function loadPublishedFaq(locale: SiteLocale): Promise<PublicFaq[]> {
  try {
    return await readPublishedFaq(locale);
  } catch (error) {
    console.error("[help] published questions unavailable, showing none", error);
    return [];
  }
}
