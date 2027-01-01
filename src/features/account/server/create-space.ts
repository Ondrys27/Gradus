import "server-only";
import { randomUUID } from "node:crypto";
import { getPublishedPlans } from "@/features/plan/catalog-server";
import { track } from "@/lib/analytics/track";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Db } from "@/lib/ops";
import {
  canCreateSpace,
  createSpaceInput,
  spaceAccountEmail,
  type SpaceCreateBlock,
  type SpaceCreateVerdict,
} from "../create-space";

/**
 * "Add a company" on the server (38.1, path B of docs/vic-firem.md). The
 * person always comes from the session (`db` is their own client); the admin
 * client only makes the company's technical account (it can not sign in:
 * no password, banned, an address nothing is ever sent to) and hands it to
 * space_create_finish(), which checks everything again under a lock and
 * makes the person its owner. Any failure deletes the technical account.
 */

export type CreateSpaceError =
  | SpaceCreateBlock
  | "invalid"
  | "notAllowed"
  | "failed";

/** Whether the account may add a company now, and how many it has. */
export async function spaceEligibility(
  db: Db,
  userId: string,
): Promise<{ verdict: SpaceCreateVerdict; owned: number; cap: number } | null> {
  const [can, plan, catalog] = await Promise.all([
    db.rpc("space_can_create"),
    db.rpc("current_plan", { _user_id: userId }),
    getPublishedPlans(),
  ]);
  if (can.error) throw can.error;
  const row = can.data?.[0];
  // No own space (an account only for the administration) or a company itself.
  if (!row) return null;
  if (plan.error) throw plan.error;
  const current = plan.data?.[0] ?? null;
  const catalogPlan = catalog.find((entry) => entry.key === current?.plan_key) ?? null;
  return {
    verdict: canCreateSpace({
      owned: row.owned,
      cap: row.cap,
      readOnly: current?.read_only ?? true,
      plan: catalogPlan,
    }),
    owned: row.owned,
    cap: row.cap,
  };
}

const BANNED_FOREVER = "876000h";

export async function createSpace(
  db: Db,
  userId: string,
  raw: unknown,
  via: "switcher" | "grady" | "mcp",
): Promise<{ ok: true; spaceId: string; name: string } | { ok: false; error: CreateSpaceError }> {
  const parsed = createSpaceInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const input = parsed.data;

  const eligibility = await spaceEligibility(db, userId);
  if (!eligibility) return { ok: false, error: "notAllowed" };
  if (!eligibility.verdict.allowed) return { ok: false, error: eligibility.verdict.reason };

  const admin = createAdminClient();
  const id = randomUUID();
  const made = await admin.auth.admin.createUser({
    id,
    email: spaceAccountEmail(id),
    email_confirm: true,
    ban_duration: BANNED_FOREVER,
    // The sign-up trigger seeds stages and contact tables in this language.
    user_metadata: { locale: input.locale },
    app_metadata: { gradus_space: true },
  });
  if (made.error || !made.data.user) {
    console.error("[spaces] creating the company account failed", made.error?.message);
    return { ok: false, error: "failed" };
  }
  const spaceId = made.data.user.id;

  const finished = await admin.rpc("space_create_finish", {
    _space: spaceId,
    _person: userId,
    _name: input.name,
    _industry: input.industry as string,
    _currency: input.currency,
    _locale: input.locale,
  });
  if (finished.error) {
    const { error: removeError } = await admin.auth.admin.deleteUser(spaceId);
    if (removeError) console.error("[spaces] removing a half-made company failed", removeError.message);
    const message = finished.error.message ?? "";
    if (message.includes("space_limit")) return { ok: false, error: "cap" };
    if (message.includes("not_allowed")) return { ok: false, error: "notAllowed" };
    if (message.includes("invalid_")) return { ok: false, error: "invalid" };
    console.error("[spaces] finishing the company failed", message);
    return { ok: false, error: "failed" };
  }

  const { data: settings } = await db
    .from("user_settings")
    .select("currency")
    .eq("user_id", userId)
    .maybeSingle();
  await track(
    "space_created",
    {
      via,
      industry: input.industry ?? "none",
      locale: input.locale,
      other_currency: Boolean(settings?.currency) && settings?.currency !== input.currency,
      owned: Math.min(eligibility.owned + 1, 100),
    },
    { userId },
  );
  return { ok: true, spaceId, name: input.name };
}

/** Renames an own company (space_rename checks the owner). */
export async function renameSpace(
  db: Db,
  userId: string,
  spaceId: string,
  name: string,
  via: "settings" | "offer" | "menu" | "grady" | "mcp",
): Promise<{ ok: true; name: string } | { ok: false; error: "invalid" | "notFound" | "failed" }> {
  const clean = name.trim();
  if (!clean || clean.length > 80) return { ok: false, error: "invalid" };
  const { data, error } = await db.rpc("space_rename", { _space: spaceId, _name: clean });
  if (error) {
    if (error.code === "P0002") return { ok: false, error: "notFound" };
    if (error.code === "22023") return { ok: false, error: "invalid" };
    console.error("[spaces] renaming failed", error.message);
    return { ok: false, error: "failed" };
  }
  await track("space_renamed", { via, added: spaceId !== userId }, { userId });
  return { ok: true, name: data ?? clean };
}
