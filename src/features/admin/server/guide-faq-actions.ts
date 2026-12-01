"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { GUIDE_FAQ_TAG } from "@/features/marketing/help/faq-data";
import { guideModelAnswerSchema } from "@/features/tutorial/guide/plan";
import { UI_MAP } from "@/features/tutorial/ui-map";
import { isAdminGuideSection } from "@/features/tutorial/ui-map/types";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PATH } from "../access";
import { FAQ_QUESTION_MAX } from "../guide-faq";
import { adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";

/**
 * Administration → Product → What people ask (32.3): an entry's corrected
 * question and answer (null = back to what Grady answered; the corrected
 * version is served to everyone who asks), whether it is published in the
 * help on the website, or the entry deleted. The owner or a full admin with
 * aal2; the database checks it again (admin_guide_faq_save / _delete) and
 * audits it without the texts. The website's help is revalidated at once.
 */

export type GuideFaqActionResult = { ok: true } | { ok: false; error: "forbidden" | "invalid" | "failed" };

const APP_KEYS = new Set(UI_MAP.filter((element) => !isAdminGuideSection(element.section)).map((element) => element.key));

const saveSchema = z.object({
  id: z.string().uuid(),
  question: z.string().trim().min(1).max(FAQ_QUESTION_MAX).nullable(),
  answer: guideModelAnswerSchema
    .refine((answer) => answer.kind !== "chat", "kind")
    .refine((answer) => (answer.steps ?? []).every((step) => APP_KEYS.has(step.key)), "steps")
    .nullable(),
  published: z.boolean(),
});

function done() {
  revalidateTag(GUIDE_FAQ_TAG);
  revalidatePath(`${ADMIN_PATH}/otazky`);
}

function failure(error: { code?: string; message: string }, what: string): GuideFaqActionResult {
  if (error.code === "42501") return { ok: false, error: "forbidden" };
  if (error.code === "22023" || error.code === "P0002") return { ok: false, error: "invalid" };
  console.error(`[admin] ${what} failed`, error.message);
  return { ok: false, error: "failed" };
}

export async function saveGuideFaq(input: z.input<typeof saveSchema>): Promise<GuideFaqActionResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editGuideFaq"))) return { ok: false, error: "forbidden" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_guide_faq_save", {
    _id: parsed.data.id,
    // null clears the corrected version (generated RPC arg types never mark nulls).
    _question: parsed.data.question as unknown as string,
    _answer: parsed.data.answer as unknown as never,
    _published: parsed.data.published,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) return failure(error, "saving a guide question");
  done();
  return { ok: true };
}

export async function deleteGuideFaq(id: string): Promise<GuideFaqActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editGuideFaq"))) return { ok: false, error: "forbidden" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_guide_faq_delete", { _id: id, _ip_hash: fingerprint("ip", ip) });
  if (error) return failure(error, "deleting a guide question");
  done();
  return { ok: true };
}
