"use client";

import { useSyncExternalStore } from "react";
import type { WorkspacePreview } from "./workspace";

/**
 * "View as Honza" (32.1): the owner looks at their own company through a
 * worker's eyes in this browser tab. Kept in sessionStorage, so it ends with
 * the tab and never reaches another device; only the owner who started it
 * gets it (a different account in the same tab ignores it). While it runs,
 * the browser's database client refuses every write (`previewBlocksRequest`),
 * on top of the read-only workspace that hides the buttons. The guard is
 * armed by the preview bar, which only the owner who started it renders.
 */

const KEY = "gradus.preview";

export type StoredPreview = WorkspacePreview & { ownerId: string };

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: StoredPreview | null } = { raw: null, value: null };

function parse(raw: string | null): StoredPreview | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredPreview>;
    if (
      typeof value.workerId !== "string" ||
      typeof value.ownerId !== "string" ||
      typeof value.name !== "string"
    ) {
      return null;
    }
    return {
      workerId: value.workerId,
      ownerId: value.ownerId,
      name: value.name.slice(0, 80),
      userId: typeof value.userId === "string" ? value.userId : null,
    };
  } catch {
    return null;
  }
}

/** The preview of this tab, whoever started it. */
export function readPreview(): StoredPreview | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw !== cache.raw) cache = { raw, value: parse(raw) };
  return cache.value;
}

function emit() {
  for (const listener of listeners) listener();
}

export function startPreview(preview: StoredPreview) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(preview));
  } catch {
    // Private mode without storage: nothing to look through.
  }
  emit();
}

export function stopPreview() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The preview this owner runs in this tab; null otherwise (and on the server). */
export function usePreview(ownerId: string | null): StoredPreview | null {
  const preview = useSyncExternalStore(subscribe, readPreview, () => null);
  return preview && ownerId && preview.ownerId === ownerId ? preview : null;
}

const WRITE_METHODS = new Set(["PATCH", "PUT", "DELETE"]);

/**
 * Functions of the browser's database client that change something. Most sit
 * behind buttons the read-only preview does not show, but some run by
 * themselves (opening a conversation marks it read, the bell marks its
 * notifications read, the timer settles idle sessions): in a preview they
 * would change the owner's own data, so they are refused like table writes.
 * Functions not listed read (global_search, activity_feed, company_tree…).
 */
export const WRITE_RPCS: ReadonlySet<string> = new Set([
  "accept_worker_invite",
  "account_notifications_read",
  "add_interested_contact_table",
  "award_xp",
  "calendar_invite_respond",
  "calendar_meeting_create",
  "calendar_set_private_default",
  "calendar_share_remove",
  "calendar_share_request_create",
  "calendar_share_request_respond",
  "calendar_share_set",
  "calendar_shared_event_delete",
  "calendar_shared_event_save",
  "calendar_sync_forget",
  "cancel_invoice",
  "chat_mark_read",
  "chat_open_direct",
  "chat_set_member_flags",
  "chat_set_muted_all",
  "choose_path",
  "company_remove_worker",
  "company_set_group_member",
  "company_update_worker",
  "create_invoice_from_deal",
  "deal_set_assignees",
  "finance_plan_write_month",
  "issue_invoice",
  "link_deal_to_booked_meeting",
  "mark_invoice_paid",
  "move_contact",
  "move_task",
  "note_collab_save",
  "note_share_remove",
  "note_share_set",
  "note_version_checkpoint",
  "pause_prospecting",
  "pause_work_session",
  "prospecting_record",
  "remove_contact_table",
  "remove_stage",
  "reward_add_manual",
  "reward_entry_update",
  "reward_payout_create",
  "reward_review",
  "reward_set_price",
  "section_access_approve",
  "section_access_request",
  "set_deposit_stage",
  "settle_idle_work_sessions",
  "space_leave",
  "start_prospecting",
  "start_work_session",
  "trash_mark_restored",
  "trash_record",
  "trash_restore_record",
  "worker_invite_request_new",
  "worker_invite_respond",
]);

/**
 * Whether a request of the browser's database client changes something:
 * every PATCH / PUT / DELETE, a POST to a table (insert, upsert) or to
 * storage (but not signed links and listings), and a call of a function
 * that writes (`WRITE_RPCS`).
 */
export function isWriteRequest(url: string, method: string): boolean {
  const verb = method.toUpperCase();
  if (WRITE_METHODS.has(verb)) return true;
  if (verb !== "POST") return false;
  let path: string;
  try {
    path = new URL(url, "http://local").pathname;
  } catch {
    return true;
  }
  const rpc = path.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/);
  if (rpc) return WRITE_RPCS.has(rpc[1]!);
  // Signed links and listings of storage are reads made with POST.
  if (/\/storage\/v1\/object\/(sign|list)\//.test(path)) return false;
  return path.includes("/rest/v1/") || path.includes("/storage/v1/object");
}

let armed = false;

/** Set by the preview bar while this tab's signed-in owner runs a preview. */
export function armPreviewGuard(on: boolean) {
  armed = on;
}

/** A write during a preview: refused in the browser, before it leaves. */
export function previewBlocksRequest(url: string, method: string): boolean {
  return armed && isWriteRequest(url, method);
}
