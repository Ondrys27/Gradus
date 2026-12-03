"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { serverTranslator } from "@/i18n/server-translator";
import { track } from "@/lib/analytics/track";
import { APP_NAME } from "@/lib/constants";
import { RESEND_PLAN } from "@/lib/email/kinds";
import { escapeHtml, sendEmail } from "@/lib/email/resend";
import { localizedPath, toSiteLocale } from "@/lib/routes";
import { isPublicSignupEnabled } from "@/lib/signup";
import { siteOrigin } from "@/lib/site-origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { METRICS_TIMEZONE } from "@/lib/analytics/metrics";
import { checkPromo, type PromoOffer } from "@/features/promo/server/promo";
import { normalizePromoCode } from "@/features/promo/link";
import {
  fullLink,
  LINK_SLUG,
  LINK_TARGET_PATHS,
  linkSlug,
  shortLink,
  TRACKED_CHANNEL_KEYS,
} from "@/features/marketing/attribution/links";
import {
  inviteBatchSize,
  INVITE_SEND_GAP_MS,
} from "@/features/marketing/attribution/invite-batch";
import { parseEmailUsage } from "../email-usage";
import { ADMIN_PATH } from "../access";
import { logAdminAction } from "./audit";
import { adminAccess, adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";
import { loadWaitlistOverview } from "./marketing-data";

/**
 * Administration → Marketing (34.3). A tracked link is made by the owner or
 * an administrator of any level (like the promo codes) through
 * admin_tracked_link_create, which checks the live admin session again and
 * writes admin_audit. The invitation of the waitlist (owner and full
 * administrators, "inviteWaitlist") sends one batch per click, only once
 * public sign-up is open.
 */

const MARKETING_PATH = `${ADMIN_PATH}/marketing`;

const linkInput = z.object({
  channel: z.enum(TRACKED_CHANNEL_KEYS),
  campaign: z.string().max(200),
  content: z.string().max(200).nullable(),
  target: z.string().refine((value) => LINK_TARGET_PATHS.includes(value)),
});

export type CreateLinkResult =
  | { ok: true; code: string; full: string; short: string; created: boolean }
  | { ok: false; error: "invalid" | "forbidden" | "failed" };

export type LinkFields = { channel: string; campaign: string; content: string; target: string };

/** Campaign and content as the link stores them, or null when they cannot be keys. */
export async function createTrackedLink(input: LinkFields): Promise<CreateLinkResult> {
  const campaign = linkSlug(input?.campaign ?? "");
  const content = linkSlug(input?.content ?? "") || null;
  const parsed = linkInput.safeParse({
    channel: input?.channel,
    campaign,
    content,
    target: input?.target,
  });
  if (!parsed.success || !LINK_SLUG.test(campaign) || (content !== null && !LINK_SLUG.test(content))) {
    return { ok: false, error: "invalid" };
  }
  const context = await adminAccess(true);
  if (!context) return { ok: false, error: "forbidden" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_tracked_link_create", {
    _channel: parsed.data.channel,
    _campaign: campaign,
    _content: content as string,
    _target: parsed.data.target,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    if (error.code === "22023") return { ok: false, error: "invalid" };
    console.error("[admin] creating a tracked link failed", error.message);
    return { ok: false, error: "failed" };
  }
  const result = (data ?? {}) as { code?: string; created?: boolean };
  if (!result.code) return { ok: false, error: "failed" };
  await track(
    "marketing_link_created",
    { channel: parsed.data.channel, via: "admin", reused: result.created === false },
    { userId: context.userId },
  );
  revalidatePath(MARKETING_PATH);
  const origin = await siteOrigin();
  const link = { channel: parsed.data.channel, campaign, content, code: result.code, target: parsed.data.target };
  return {
    ok: true,
    code: result.code,
    full: fullLink(origin, link),
    short: shortLink(origin, result.code),
    created: result.created !== false,
  };
}

export type InviteResult =
  | { ok: true; sent: number; failed: number; remaining: number; limited: boolean }
  | {
      ok: false;
      error: "forbidden" | "signupClosed" | "promo" | "nobody" | "emailLimit" | "failed";
    };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One batch of the invitation (34.3): confirmed people on the waitlist
 * without an account, each at most once, with a promo code when one is
 * chosen. The batch is as large as Resend's plan still allows today and this
 * month (invite-batch.ts); the rest waits for the next click. Audited before
 * anything is sent; addresses never go to the audit.
 */
export async function sendWaitlistInvites(promoInput: string | null): Promise<InviteResult> {
  const context = await adminAccessFor("inviteWaitlist");
  if (!context) return { ok: false, error: "forbidden" };
  if (!isPublicSignupEnabled()) return { ok: false, error: "signupClosed" };

  const admin = createAdminClient();
  let promo: PromoOffer | null = null;
  if (promoInput && promoInput.trim()) {
    const checked = await checkPromo(normalizePromoCode(promoInput), admin).catch(() => null);
    if (!checked?.ok) return { ok: false, error: "promo" };
    promo = checked.offer;
  }

  const overview = await loadWaitlistOverview(false, admin);
  if (overview.invitable === 0) return { ok: false, error: "nobody" };
  const usage = await admin.rpc("admin_email_usage", { _tz: METRICS_TIMEZONE });
  if (usage.error) {
    console.error("[admin] e-mail usage failed", usage.error.message);
    return { ok: false, error: "failed" };
  }
  const counted = parseEmailUsage(usage.data);
  const size = inviteBatchSize({
    waiting: overview.invitable,
    sentToday: counted.today,
    sentThisMonth: counted.month,
    plan: RESEND_PLAN,
  });
  if (size === 0) return { ok: false, error: "emailLimit" };

  const audited = await logAdminAction(context, "update", "marketing.waitlist_invite", {
    batch: size,
    promo: promo?.code ?? null,
  });
  if (!audited) return { ok: false, error: "failed" };

  const claimed = await admin.rpc("waitlist_invite_claim", {
    _limit: size,
    _promo: promo?.code as string,
    _include_internal: false,
  });
  if (claimed.error) {
    console.error("[admin] claiming the waitlist batch failed", claimed.error.message);
    return { ok: false, error: "failed" };
  }

  const origin = await siteOrigin();
  const failed: string[] = [];
  let sent = 0;
  for (const [index, person] of (claimed.data ?? []).entries()) {
    if (index > 0) await sleep(INVITE_SEND_GAP_MS);
    const result = await sendEmail(inviteEmail(person.email, toSiteLocale(person.locale), origin, promo));
    if (result.ok) sent += 1;
    else failed.push(person.id);
  }
  if (failed.length) {
    const released = await admin.rpc("waitlist_invite_release", { _ids: failed });
    if (released.error) console.error("[admin] releasing failed invitations failed", released.error.message);
  }
  await track(
    "waitlist_invites_sent",
    { sent, failed: failed.length, promo: promo !== null },
    { userId: context.userId, admin },
  );
  revalidatePath(MARKETING_PATH);
  const remaining = Math.max(0, overview.invitable - sent);
  return { ok: true, sent, failed: failed.length, remaining, limited: size < overview.invitable };
}

/** The invitation in the person's language: the registration with the code and the campaign's UTM. */
function inviteEmail(
  to: string,
  locale: "cs" | "en",
  origin: string,
  promo: PromoOffer | null,
) {
  const t = serverTranslator(locale);
  const params = new URLSearchParams({
    utm_source: "email",
    utm_medium: "email",
    utm_campaign: "waitlist-invite",
  });
  if (promo) params.set("kod", promo.code);
  const link = `${origin}${localizedPath("register", locale)}?${params.toString()}`;
  const values = { appName: APP_NAME };
  const promoLine = promo
    ? t("email.waitlistInvite.promo", {
        code: promo.code,
        benefit: t(`promo.benefit.${promo.benefit}`, { value: promo.value }),
      })
    : null;
  const lines = [
    t("email.waitlistInvite.intro", values),
    ...(promoLine ? ["", promoLine] : []),
    "",
    link,
    "",
    t("email.waitlistInvite.why", values),
  ];
  return {
    kind: "waitlist_invite" as const,
    to,
    subject: t("email.waitlistInvite.subject", values),
    text: lines.join("\n"),
    html: `<p>${escapeHtml(t("email.waitlistInvite.intro", values))}</p>
${promoLine ? `<p><strong>${escapeHtml(promoLine)}</strong></p>` : ""}
<p><a href="${escapeHtml(link)}">${escapeHtml(t("email.waitlistInvite.button", values))}</a></p>
<p>${escapeHtml(t("email.waitlistInvite.why", values))}</p>`,
  };
}
