import { NextResponse } from "next/server";
import { faqPlanFor } from "@/features/grady/server/guide-answer";
import { loadToolWorkspace } from "@/features/grady/server/tools/context";
import { guideModelAnswerSchema } from "@/features/tutorial/guide/plan";
import type { GuideFaqItem, GuideFaqResponse } from "@/features/tutorial/guide/protocol";
import { appAudience } from "@/features/tutorial/ui-map/access";
import { isAdminGuideSection, isGuideSection } from "@/features/tutorial/ui-map/types";
import { instrumentRoute } from "@/lib/analytics/instrument";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** At most this many questions under the field. */
const FAQ_IN_APP = 5;

/**
 * "People often ask" under the question field of the guide (32.3): the
 * questions an administrator published for the section, in the person's
 * language, most asked first. Each answer is the plan the guide would give
 * this person (steps checked against their rights). Signed in only; the
 * administration's sections never.
 */
export const GET = instrumentRoute("api.guide.faq", async (request: Request) => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const raw = new URL(request.url).searchParams.get("section");
  const section = raw && isGuideSection(raw) && !isAdminGuideSection(raw) ? raw : null;
  if (!section) return NextResponse.json({ items: [] } satisfies GuideFaqResponse);

  const admin = createAdminClient();
  const [{ data: settings }, { data: profile }, { data: space }] = await Promise.all([
    supabase.from("user_settings").select("locale").eq("user_id", userId).maybeSingle(),
    admin.from("profiles").select("is_internal").eq("id", userId).maybeSingle(),
    supabase.rpc("current_workspace_id"),
  ]);
  const locale = settings?.locale === "cs" ? "cs" : "en";
  let query = admin
    .from("guide_faq")
    .select("id, question, edited_question, answer, edited_answer, internal_only")
    .eq("published", true)
    .eq("section", section)
    .eq("locale", locale)
    .order("asked", { ascending: false })
    .limit(FAQ_IN_APP);
  if (!profile?.is_internal) query = query.eq("internal_only", false);
  const { data, error } = await query;
  if (error) {
    console.error("guide faq not read", error.message);
    return NextResponse.json({ items: [] } satisfies GuideFaqResponse);
  }
  const audience = appAudience(
    await loadToolWorkspace(supabase, userId, typeof space === "string" && space ? space : userId),
  );
  const items: GuideFaqItem[] = (data ?? []).flatMap((row) => {
    const parsed = guideModelAnswerSchema.safeParse(row.edited_answer ?? row.answer);
    if (!parsed.success) return [];
    return [
      {
        id: row.id,
        question: row.edited_question ?? row.question,
        plan: faqPlanFor(parsed.data, { audience, section, locale }),
      },
    ];
  });
  return NextResponse.json({ items } satisfies GuideFaqResponse, {
    headers: { "Cache-Control": "private, max-age=60" },
  });
});
