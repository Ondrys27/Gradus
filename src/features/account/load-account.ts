import "server-only";
import { cookies } from "next/headers";
import { toPlanSnapshot } from "@/features/plan/plan";
import { GRANT_ROWS_LIMIT, grantsFromRows } from "@/features/workers/permissions-catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { USER_SETTINGS_COLUMNS } from "@/lib/user-settings";
import { showcaseRoleFor } from "@/features/tutorial/showcase/server/settings";
import { loadWorkerBillingVisible } from "@/features/plan/worker-billing-server";
import { ALL_SPACES_VIEW, SPACE_VIEW_COOKIE } from "./space-cookie";
import { toSpaces, withJobTitles } from "./spaces";
import { PROFILE_COLUMNS, type AccountSnapshot, type WorkerAccount } from "./types";

/**
 * Verifies the session and loads profile, settings, roles and the active
 * space in one go. Runs in the app layout, which Next.js keeps across page
 * changes, so this happens once per app start (and after a switch of the
 * space, which reloads the app), never per navigation.
 *
 * The active space is the database's answer (current_workspace_id() with the
 * cookie the server client sends): the space picked when the account belongs
 * there, else its default. The worker record is the one of that space.
 */
export async function loadAccount(): Promise<AccountSnapshot | null> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return null;
  const userId = claims.sub;

  const fetchAll = () =>
    Promise.all([
      supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle(),
      supabase
        .from("user_settings")
        .select(USER_SETTINGS_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.rpc("current_workspace_id"),
      supabase.rpc("my_spaces"),
      // The person's position in each company: the role the switcher shows (36.5).
      supabase
        .from("workers")
        .select("id, job_title")
        .eq("user_id", userId)
        .eq("status", "active")
        .limit(50),
    ]);

  // The own space's plan is the usual answer: asked together with the rest
  // instead of after it (35.1), and asked again only in someone else's company.
  // (A query builder runs only once awaited or then-ed: `.then` starts it now.)
  const readOwnPlan = () => supabase.rpc("current_plan", { _user_id: userId }).then((result) => result);
  let ownPlan = readOwnPlan();
  // Neither depends on the account's rows; both cached on the server.
  const workerBillingRead = loadWorkerBillingVisible().catch(() => false);

  let [profile, settings, roles, space, spaceRows, workerTitles] = await fetchAll();

  // Accounts created before the sign-up trigger existed get initialised on first visit.
  if (!profile.data || !settings.data) {
    const { error } = await createAdminClient().rpc("initialize_user", { _user_id: userId });
    if (error) throw error;
    [profile, settings, roles, space, spaceRows, workerTitles] = await fetchAll();
    ownPlan = readOwnPlan();
  }
  if (!profile.data || !settings.data) throw new Error("Account data is missing");
  if (space.error) throw space.error;
  if (spaceRows.error) throw spaceRows.error;
  const spaceId = space.data ?? userId;
  const listedSpaces = toSpaces(spaceRows.data);
  // The account owns the active space: its own, or a company it added (38.1).
  const ownsActive =
    spaceId === userId || listedSpaces.some((entry) => entry.spaceId === spaceId && entry.role === "owner");

  // The worker record of the active space; none in a space the account owns.
  const workerRow =
    ownsActive
      ? { data: null, error: null }
      : await supabase
          .from("workers")
          .select("id, owner_id, name, job_title")
          .eq("user_id", userId)
          .eq("owner_id", spaceId)
          .eq("status", "active")
          .maybeSingle();
  if (workerRow.error) throw workerRow.error;

  let worker: WorkerAccount | null = null;
  if (workerRow.data) {
    // RLS returns only this worker's own rights.
    const { data: grants, error } = await supabase
      .from("worker_permission_grants")
      .select("section, action, allowed")
      .eq("worker_id", workerRow.data.id)
      .limit(GRANT_ROWS_LIMIT);
    if (error) throw error;
    worker = {
      id: workerRow.data.id,
      ownerId: workerRow.data.owner_id,
      name: workerRow.data.name,
      jobTitle: workerRow.data.job_title,
      grants: grantsFromRows(grants),
    };
  }

  const roleNames = (roles.data ?? []).map((row) => row.role);
  const spaces = withJobTitles(listedSpaces, workerTitles.error ? null : workerTitles.data);
  // "All companies" (36.6) only means something with more than one.
  const allSpaces =
    spaces.length > 1 && (await cookies()).get(SPACE_VIEW_COOKIE)?.value === ALL_SPACES_VIEW;
  // The active space's plan: in a company, the owner's.
  // An added company (38.1) rides on the person's plan; asked for it so it is read only once archived.
  const addedCompany = ownsActive && spaceId !== userId;
  const [{ data: planRows, error: planError }, showcase, workerBilling, company] = await Promise.all([
    worker
      ? supabase.rpc("current_plan", { _user_id: worker.ownerId })
      : addedCompany
        ? supabase.rpc("current_plan", { _user_id: spaceId })
        : ownPlan,
    // The showcase (27.4): only the app's owner and admins and a stage account ever get one.
    showcaseRoleFor({
      roles: roleNames,
      email: typeof claims.email === "string" ? claims.email : "",
      appMetadata: claims.app_metadata,
    }).catch(() => null),
    workerBillingRead,
    // The currency of an added company (its settings row, readable by its owner through RLS).
    addedCompany
      ? supabase
          .from("user_settings")
          .select("currency")
          .eq("user_id", spaceId)
          .maybeSingle()
          .then(({ data }) => data)
      : Promise.resolve(null),
  ]);
  if (planError) console.error("[account] current_plan failed", planError);

  return {
    plan: toPlanSnapshot(planRows?.[0] ?? null),
    user: { id: userId, email: typeof claims.email === "string" ? claims.email : "" },
    profile: profile.data,
    settings: settings.data,
    roles: roleNames,
    showcase,
    workerBilling,
    worker,
    spaceId: worker?.ownerId ?? (ownsActive ? spaceId : userId),
    companyCurrency: company?.currency ?? null,
    // Without the positions the switcher only says "worker"; never a reason to fail the start.
    spaces,
    allSpaces,
  };
}
