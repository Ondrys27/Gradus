import { RESEND_PLANS, type ResendPlan } from "@/lib/email/kinds";

/**
 * The invitation of the waitlist after launch (34.3, Administration →
 * Marketing → Waitlist): one click sends one batch, as large as Resend's
 * plan still allows today and this month, keeping a reserve for the app's
 * own e-mails (confirmations, password resets). Pure; the server action
 * reads the e-mails sent so far (email_log) and sends.
 */

/** E-mails left for the app itself whatever the invitations take. */
export const INVITE_RESERVE = 30;
/** At most this many per click: one action stays well inside the function's time. */
export const INVITE_BATCH_MAX = 40;
/** A pause between two e-mails, under Resend's 2 requests a second. */
export const INVITE_SEND_GAP_MS = 600;

export function inviteBatchSize(input: {
  waiting: number;
  sentToday: number;
  sentThisMonth: number;
  plan: ResendPlan;
}): number {
  const { daily, monthly } = RESEND_PLANS[input.plan];
  const leftToday = daily === null ? Infinity : daily - input.sentToday - INVITE_RESERVE;
  const leftMonth = monthly - input.sentThisMonth - INVITE_RESERVE;
  const room = Math.min(leftToday, leftMonth, INVITE_BATCH_MAX, input.waiting);
  return Math.max(0, Math.floor(room));
}
