"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { getLocale } from "next-intl/server";
import { track } from "@/lib/analytics/track";
import { isFreshRecoverySession } from "@/lib/auth/recovery";
import { HOME_PATH, loginPath, safeNextPath } from "@/lib/auth/routes";
import { START_COOKIE } from "@/lib/motion-level";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "@/i18n/locale-cookie";
import { localizedPath } from "@/lib/routes";
import { locales, type Locale } from "@/i18n/locales";
import {
  countryFromTimeZone,
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
  regionFormats,
} from "@/lib/region";
import { runInBackground } from "@/features/errors/alerts/server/background";
import { mailWelcomeBeta } from "@/features/feedback/server/notify";
import { siteOrigin } from "@/lib/site-origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isPublicSignupEnabled } from "@/lib/signup";
import { TERMS_VERSION } from "@/config/legal";
import { inviteEmailMatches, isValidInviteCode } from "./invite-code";
import { isE2eTestAccount } from "./e2e-account";
import { isEmailConfirmationRequired } from "./email-confirmation";
import { codeGuard, codesLocked, recordWrongCode } from "./code-attempts-server";
import { decideSignup, signupSource, wantsE2ePublicSignup } from "./signup-mode";
import { parseSignupPlan } from "./signup-plan";
import { checkPromo, redeemPromo } from "@/features/promo/server/promo";
import { saveSignupAttribution } from "@/features/marketing/attribution/server";
import { findOpenWorkerInvite, type OpenWorkerInvite } from "./worker-invite";
import { registrationNeedsConfirmation } from "./invite-link";
import { sendSignupConfirmation } from "./server/confirmation";
import {
  authErrorKey,
  fieldErrorsFrom,
  forgotPasswordSchema,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
  type FormState,
} from "./schemas";

async function setLocaleCookie(locale: string) {
  if (!locales.includes(locale as Locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
  });
}

/** The UI language follows `user_settings.locale` from the moment of sign-in. */
async function syncLocaleFromSettings(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_settings")
    .select("locale")
    .eq("user_id", userId)
    .maybeSingle();
  if (data?.locale) await setLocaleCookie(data.locale);
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  // An unconfirmed account gets "emailNotConfirmed" and the form offers a new link.
  if (error || !data.user) return { error: authErrorKey(error), values };

  await syncLocaleFromSettings(data.user.id);
  await track("signed_in", {}, { userId: data.user.id });
  // The start of the app plays after a sign-in (35.2).
  (await cookies()).delete(START_COOKIE);
  // Replace, not push: the sign-in page must not stay in the history under
  // the app, or Back leads to it, the middleware sends a signed-in user back
  // to the app and everything (the first-login wizard too) loads again.
  redirect(safeNextPath(String(formData.get("next") ?? "")), RedirectType.replace);
}

/**
 * Accounts are created only here (sign-ups are disabled in Supabase). With an
 * invite code (beta or a worker invite) the account gets beta; without one,
 * and only when PUBLIC_SIGNUP_ENABLED is on, a 14-day trial, which the
 * database starts for every new account by itself. The terms and the privacy
 * policy must be accepted; when and which version (and the optional consent
 * to news) the server writes into the profile, never the browser. Wrong
 * invite and promo codes count towards a pause per address and e-mail
 * (code-attempts.ts). A plan picked on the website stays with the trial as
 * the selected plan (subscriptions.chosen_*).
 * E-mail confirmation follows Supabase's own switch (isEmailConfirmationRequired):
 * when it is on, the account is created unconfirmed, Supabase sends the
 * confirmation e-mail and the form says to check the inbox instead of signing in.
 */
export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  const values = {
    displayName: String(formData.get("displayName") ?? ""),
    email: String(formData.get("email") ?? ""),
    inviteCode: String(formData.get("inviteCode") ?? ""),
    promoCode: String(formData.get("promoCode") ?? ""),
    terms: formData.get("terms") === "on" ? "on" : "",
    marketing: formData.get("marketing") === "on" ? "on" : "",
  };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const code = parsed.data.inviteCode;
  // Guessing codes: during a pause every code is refused, a right one too.
  const guard =
    code || parsed.data.promoCode ? await codeGuard(parsed.data.email) : null;
  if (guard && (await codesLocked(guard))) return { error: "tooManyCodeAttempts", values };
  const expected = process.env.INVITE_CODE;
  const betaCodeMatches = Boolean(code) && isValidInviteCode(code, expected);
  let workerInvite: OpenWorkerInvite | null = null;
  if (code && !betaCodeMatches) {
    workerInvite = await findOpenWorkerInvite(code).catch((error) => {
      console.error("[auth] worker invite lookup failed", error);
      return null;
    });
  }
  const decision = decideSignup({
    code,
    betaCodeMatches,
    workerInviteFound: Boolean(workerInvite),
    betaCodeConfigured: Boolean(expected),
    // The tests' own accounts may sign up publicly outside production (signup-mode.ts).
    publicSignup:
      isPublicSignupEnabled() ||
      (wantsE2ePublicSignup(await headers()) && isE2eTestAccount(parsed.data.email)),
  });
  if (decision.kind === "error") {
    if (decision.error === "invalidInvite" && guard) await recordWrongCode(guard, "invite", "submit");
    return decision.field
      ? { fieldErrors: { [decision.field]: decision.error }, values }
      : { error: decision.error, values };
  }
  if (workerInvite && !inviteEmailMatches(workerInvite.email, parsed.data.email)) {
    return { fieldErrors: { email: "inviteEmailMismatch" }, values };
  }
  // A partner's code: refused with its reason before any account exists. A
  // worker joins someone's team and pays for nothing, so theirs is ignored.
  const promoCode = decision.kind === "worker" ? "" : parsed.data.promoCode;
  if (promoCode) {
    const promo = await checkPromo(promoCode).catch((error) => {
      console.error("[auth] promo check failed", error);
      return { ok: false as const, problem: "unavailable" as const };
    });
    if (!promo.ok) {
      if (promo.problem === "not_found" && guard) await recordWrongCode(guard, "promo", "submit");
      return { promo: promo.problem, values };
    }
  }

  const locale = await getLocale();
  const admin = createAdminClient();
  // The tests' own accounts have no inbox; outside production they start confirmed.
  // A worker invited to this very address needs no second confirmation: the invite came there.
  const confirmEmail =
    !isE2eTestAccount(parsed.data.email) &&
    registrationNeedsConfirmation({
      confirmationRequired: await isEmailConfirmationRequired(),
      workerInviteEmail: decision.kind === "worker" ? workerInvite?.email : null,
      email: parsed.data.email,
    });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: !confirmEmail,
    // The name lets the database pick the @username from it (34.4), not from the e-mail.
    user_metadata: { locale, ...(parsed.data.displayName ? { display_name: parsed.data.displayName } : {}) },
  });
  if (createError || !created.user) {
    const key = authErrorKey(createError);
    if (key === "emailTaken") return { fieldErrors: { email: key }, values };
    if (key === "weakPassword") return { fieldErrors: { password: key }, values };
    console.error("[auth] createUser failed", createError);
    return { error: key, values };
  }

  // The database trigger has created profile, settings and role. Fill in what the browser told us.
  const userId = created.user.id;

  const rollback = async (what: string, error: unknown) => {
    console.error(`[auth] ${what} failed`, error);
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) console.error("[auth] rollback of new account failed", deleteError);
  };

  // The consent is part of the account: without its record the account goes again.
  const consentAt = new Date().toISOString();
  const { error: consentError } = await admin
    .from("profiles")
    .update({
      terms_accepted_at: consentAt,
      terms_version: TERMS_VERSION,
      marketing_consent_at: parsed.data.marketing === "on" ? consentAt : null,
    })
    .eq("id", userId);
  if (consentError) {
    await rollback("recording the consent", consentError);
    return { error: "generic", values };
  }
  // Where the account came from (34.3): the first touch of the website, never an IP address.
  await saveSignupAttribution(admin, userId);

  // A worker's account is bound to the owner's worker record, or not created at all.
  if (decision.kind === "worker") {
    const { error: acceptError } = await admin.rpc("accept_worker_invite", {
      _code: code,
      _user_id: userId,
    });
    if (acceptError) {
      await rollback("accept_worker_invite", acceptError);
      return { fieldErrors: { inviteCode: "invalidInvite" }, values };
    }
  }
  // Invited accounts leave the trial the database started for them. A worker's
  // beta comes through the company: no plan of their own, the owner pays for the seat.
  if (decision.kind === "beta" || decision.kind === "worker") {
    const grant = decision.kind === "worker" ? "grant_worker_plan" : "grant_beta_plan";
    const { error: betaError } = await admin.rpc(grant, { _user_id: userId });
    if (betaError) {
      await rollback(grant, betaError);
      return { error: "generic", values };
    }
  }
  // After the plan is settled, so extra trial days extend the trial this account really has.
  // A code used up in the meantime loses only the code, never the account.
  if (promoCode) {
    const redeemed = await redeemPromo(userId, promoCode, "signup", admin).catch((error) => {
      console.error("[auth] promo redeem failed", error);
      return null;
    });
    if (redeemed && !redeemed.ok) console.error("[auth] promo not redeemed", redeemed.problem);
  }
  // The plan picked on the website, shown in Settings → Subscription until the account pays.
  const chosen =
    decision.kind === "trial"
      ? parseSignupPlan({ tarif: parsed.data.plan, obdobi: parsed.data.billing })
      : null;
  if (chosen) {
    const { error: chosenError } = await admin
      .from("subscriptions")
      .update({ chosen_plan_key: chosen.planKey, chosen_billing: chosen.billing, chosen_at: consentAt })
      .eq("user_id", userId);
    if (chosenError) console.error("[auth] saving the selected plan failed", chosenError);
  }
  const timeZone = isValidTimeZone(parsed.data.timeZone) ? parsed.data.timeZone : DEFAULT_TIME_ZONE;
  const country = countryFromTimeZone(timeZone);
  const formats = regionFormats(country);
  const [settingsResult, profileResult] = await Promise.all([
    admin
      .from("user_settings")
      .update({
        timezone: timeZone,
        ...(country ? { country_code: country } : {}),
        currency: formats.currency,
        date_format: formats.dateFormat,
        time_format: formats.timeFormat,
        number_format: formats.numberFormat,
        first_day_of_week: formats.weekStartsOn,
      })
      .eq("user_id", userId),
    parsed.data.displayName
      ? admin.from("profiles").update({ display_name: parsed.data.displayName }).eq("id", userId)
      : Promise.resolve({ error: null }),
  ]);
  if (settingsResult.error) console.error("[auth] initial settings failed", settingsResult.error);
  if (profileResult.error) console.error("[auth] initial profile failed", profileResult.error);

  await track("account_registered", { method: decision.kind }, { userId, admin });
  await track(
    "signup_completed",
    {
      from: signupSource({ kind: decision.kind, promoCode: Boolean(promoCode), planPicked: Boolean(chosen) }),
      method: decision.kind,
      ...(chosen ? { plan: chosen.planKey, billing: chosen.billing } : {}),
      marketing_consent: parsed.data.marketing === "on",
    },
    { userId, admin },
  );
  if (decision.kind === "worker") {
    await track("worker_invite_accepted", { via: "signup" }, { userId, admin });
  }
  // A tester with an invitation gets a welcome e-mail; a failure only shows in the log.
  if (decision.kind === "beta" || decision.kind === "worker") {
    const origin = await siteOrigin().catch(() => null);
    runInBackground("welcome-email", async () => {
      const ok = await mailWelcomeBeta(parsed.data.email, {
        name: parsed.data.displayName || null,
        origin,
        locale,
      });
      await track("welcome_email_sent", { ok }, { userId, admin });
    });
  }

  await setLocaleCookie(locale);
  if (confirmEmail) {
    // Gradus's own e-mail in the person's language. A failed send only shows
    // in the log: the sign-in page offers a new link.
    const sent = await sendSignupConfirmation(parsed.data.email, locale);
    if (!sent.ok) console.error("[auth] confirmation e-mail failed", sent.reason);
    return { success: true, values: { email: parsed.data.email } };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (signInError) redirect(loginPath(locale));

  // Replace: Back from the wizard that follows must not return to the form.
  redirect(HOME_PATH, RedirectType.replace);
}

/**
 * A new confirmation link, in Gradus's template and the account's language.
 * Always reports success (except the one-minute pause) so the form cannot be
 * used to find out who has an account.
 */
export async function resendConfirmation(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };
  const sent = await sendSignupConfirmation(parsed.data.email, null);
  if (!sent.ok) {
    if (sent.reason === "rateLimited") return { error: "rateLimited", values };
    console.error("[auth] resend confirmation failed");
  }
  return { success: true, values };
}

/** Always reports success so the form cannot be used to find out who has an account. */
export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const origin = await siteOrigin();
  const resetPath = localizedPath("resetPassword", await getLocale());
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(resetPath)}`,
  });
  if (error) {
    const key = authErrorKey(error);
    if (key === "rateLimited") return { error: key, values };
    console.error("[auth] resetPasswordForEmail failed", error);
  }
  return { success: true, values };
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub || !isFreshRecoverySession(claims.claims.amr)) {
    return { error: "linkExpired" };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const key = authErrorKey(error);
    if (key === "samePassword" || key === "weakPassword") return { fieldErrors: { password: key } };
    return { error: key };
  }

  await syncLocaleFromSettings(claims.claims.sub);
  redirect(HOME_PATH, RedirectType.replace);
}
