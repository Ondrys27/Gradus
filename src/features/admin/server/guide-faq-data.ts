import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { GUIDE_FAQ_PAGE_SIZE, parseFaqAnswer, type GuideFaqRow } from "../guide-faq";
import type { AdminQuery } from "./metrics-data";

/**
 * The questions to Grady's guide asked in the period (32.3), most asked
 * first, with the answer, the corrected version and the counts; internal
 * accounts only with the switch of the top bar. Admin client after the
 * page's guard; no account in any of it.
 */
export async function loadGuideFaq(
  q: AdminQuery,
  filters: { section: string | null; page: number },
): Promise<{ rows: GuideFaqRow[]; total: number }> {
  const { data, error } = await createAdminClient().rpc("admin_guide_faq_list", {
    _from: q.range.from,
    _to: q.range.to,
    _section: filters.section ?? undefined,
    _include_internal: q.view.internal,
    _limit: GUIDE_FAQ_PAGE_SIZE,
    _offset: filters.page * GUIDE_FAQ_PAGE_SIZE,
  });
  if (error) throw new Error(`admin_guide_faq_list: ${error.message}`);
  const rows = (data ?? []).map((row) => ({
    id: row.id,
    section: row.section,
    locale: row.locale,
    question: row.question,
    editedQuestion: row.edited_question ?? null,
    answer: parseFaqAnswer(row.answer),
    editedAnswer: parseFaqAnswer(row.edited_answer),
    published: row.published,
    internalOnly: row.internal_only,
    askedPeriod: Number(row.asked_period),
    cachedPeriod: Number(row.cached_period),
    asked: row.asked,
    helpful: row.helpful,
    unhelpful: row.unhelpful,
    lastAskedAt: row.last_asked_at,
    editedAt: row.edited_at ?? null,
  }));
  return { rows, total: Number(data?.[0]?.total ?? 0) };
}
