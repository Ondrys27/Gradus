"use server";

import { ownsSpace } from "@/features/account/space-owner";
import { undoRecords, type UndoRecord } from "@/features/grady/tools/records";
import { isTrashKind } from "@/features/trash/trash";
import { track } from "@/lib/analytics/track";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isMcpLevel } from "../levels";
import { consentSpaces, needsSecondFactor } from "./consent";
import { extendGrantSpaces, revokeGrant, setGrantLevel } from "./store";

/**
 * Settings → Integrations → Connected apps (28.8): change the level of a
 * connection or disconnect it (its tokens end at once), restore from the
 * trash, and the owner's switch of connected apps for the company. The
 * admin client only touches the person's own grants (always filtered by the
 * session's user); restoring goes through the person's own client.
 */

export type McpActionResult =
  { ok: true } | { ok: false; error: "forbidden" | "notFound" | "invalid" | "changed" | "failed" };

async function sessionUser() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  return { db, userId: data?.claims?.sub ?? null };
}

export async function setConnectedAppLevel(
  grantId: string,
  level: string,
): Promise<McpActionResult> {
  const { userId } = await sessionUser();
  if (!userId) return { ok: false, error: "forbidden" };
  if (!isMcpLevel(level)) return { ok: false, error: "invalid" };
  const admin = createAdminClient();
  const before = await admin
    .from("mcp_grants")
    .select("level")
    .eq("id", grantId)
    .eq("user_id", userId)
    .maybeSingle();
  const row = await setGrantLevel(admin, userId, grantId, level);
  if (!row) return { ok: false, error: "notFound" };
  if (before.data && isMcpLevel(before.data.level)) {
    await track("mcp_level_changed", { from: before.data.level, to: level }, { userId, admin });
  }
  return { ok: true };
}

export async function disconnectApp(grantId: string): Promise<McpActionResult> {
  const { userId } = await sessionUser();
  if (!userId) return { ok: false, error: "forbidden" };
  const admin = createAdminClient();
  const done = await revokeGrant(admin, userId, grantId);
  if (!done) return { ok: false, error: "notFound" };
  await track("mcp_client_disconnected", { by: "user" }, { userId, admin });
  return { ok: true };
}

/**
 * "Let Claude into company X too" (38.2): widens one live connection of the
 * person by a company they are a member of, with the level the connection
 * already has. The company must allow connected apps (the same check as the
 * consent screen, with the person's own client); the change goes to the
 * admin audit and shows in Settings → Connected apps.
 */
export async function extendConnectedAppSpace(
  grantId: string,
  spaceId: string,
): Promise<McpActionResult> {
  const { db, userId } = await sessionUser();
  if (!userId) return { ok: false, error: "forbidden" };
  if (typeof grantId !== "string" || typeof spaceId !== "string") return { ok: false, error: "invalid" };
  // Like the consent screen: an account with a second factor widens a connection only with it.
  if (await needsSecondFactor(db)) return { ok: false, error: "forbidden" };
  const spaces = await consentSpaces(db).catch(() => null);
  const space = spaces?.find((item) => item.spaceId === spaceId);
  if (!space) return { ok: false, error: "notFound" };
  if (!space.open) return { ok: false, error: "forbidden" };
  const admin = createAdminClient();
  const row = await extendGrantSpaces(admin, userId, grantId, spaceId);
  if (!row) return { ok: false, error: "notFound" };
  const { error } = await admin.from("admin_audit").insert({
    user_id: userId,
    kind: "update",
    target: "mcp.grant_spaces",
    detail: { grant: grantId, space: spaceId, companies: row.space_ids.length, level: row.level },
  });
  if (error) console.error("mcp: audit of the widened connection failed", error.message);
  // Not mcp_client_connected: that counts new connections (the administration's MCP widget);
  // a widened one is ai_connect "extended", sent by the window.
  return { ok: true };
}

/** Back from the trash, with the person's own client and current rights. */
export async function restoreFromTrash(trashId: string): Promise<McpActionResult> {
  const { db, userId } = await sessionUser();
  if (!userId) return { ok: false, error: "forbidden" };
  const { data: item, error } = await db
    .from("trash_items")
    .select("id, kind, record_id, records, restored_at")
    .eq("id", trashId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error && error.code !== "22P02") return { ok: false, error: "failed" };
  if (!item || item.restored_at || !isTrashKind(item.kind)) return { ok: false, error: "notFound" };
  if (item.kind === "deal" || item.kind === "contact") {
    const restored = await db.rpc("trash_restore_record", {
      _kind: item.kind,
      _id: item.record_id,
    });
    if (restored.error)
      return { ok: false, error: restored.error.code === "42501" ? "forbidden" : "failed" };
  } else {
    const records = (Array.isArray(item.records) ? item.records : []) as unknown as UndoRecord[];
    const outcome = await undoRecords(db, records);
    if (!outcome.ok)
      return { ok: false, error: outcome.reason === "changed" ? "changed" : "failed" };
    await db.rpc("trash_mark_restored", { _id: item.id });
  }
  await track("trash_restored", { kind: item.kind, via: "settings" }, { userId });
  return { ok: true };
}

/** The owner's switch: connected apps of the company's people on or off (their own space stays theirs). */
export async function setCompanyMcp(enabled: boolean): Promise<McpActionResult> {
  const { db, userId } = await sessionUser();
  if (!userId) return { ok: false, error: "forbidden" };
  // The company open now when the account owns it: its own, or one it added (38.1).
  const { data: space } = await db.rpc("current_workspace_id");
  const target = typeof space === "string" && (await ownsSpace(db, userId, space)) ? space : userId;
  const { error } = await db
    .from("mcp_space_settings")
    .upsert({ space_id: target, enabled }, { onConflict: "space_id" });
  if (error) return { ok: false, error: "failed" };
  await track("mcp_company_toggled", { enabled }, { userId });
  return { ok: true };
}
