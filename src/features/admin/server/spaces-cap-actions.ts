"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PATH } from "../access";
import { validOwnedSpacesCap } from "../spaces-cap";
import { adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";

/**
 * Administration → Settings → Plans: how many own companies one account may
 * have (38.1, app_settings.owned_spaces_cap, 10 without a row; the own space
 * counts). An abuse guard, not a price. The owner or a full admin with aal2;
 * the database checks the value and audits the change.
 */
export async function saveOwnedSpacesCap(
  max: number,
): Promise<{ ok: true } | { ok: false; error: "forbidden" | "invalid" | "failed" }> {
  if (!validOwnedSpacesCap(max)) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editPlans"))) return { ok: false, error: "forbidden" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_app_setting", {
    _key: "owned_spaces_cap",
    _value: { max },
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    console.error("[admin] saving the owned spaces cap failed", error.message);
    return { ok: false, error: "failed" };
  }
  revalidatePath(`${ADMIN_PATH}/tarify`);
  return { ok: true };
}

