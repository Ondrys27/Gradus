"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SECURITY_PATH } from "../nav";
import { adminAccess, adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";
import { currentDeviceId, forgetThisDevice } from "./trusted-devices";

/**
 * Administration → Security (step 32.4). The switch is the owner's and wants
 * the code (admin_set_trusted_devices checks it again); a device is removed
 * by its own administrator, anyone's by the owner with the code
 * (admin_trusted_device_revoke). Both audited in the database.
 */

export type SecurityResult = { ok: true } | { ok: false; error: "denied" | "codeRequired" | "failed" };

const errorOf = (error: { code?: string; message: string }): SecurityResult => {
  if (/code_required/.test(error.message)) return { ok: false, error: "codeRequired" };
  if (error.code === "42501") return { ok: false, error: "denied" };
  console.error("[admin] security change failed", error.message);
  return { ok: false, error: "failed" };
};

export async function setTrustedDevices(enabled: boolean): Promise<SecurityResult> {
  if (!(await adminAccessFor("editAdminSecurity"))) return { ok: false, error: "denied" };
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return { ok: false, error: "failed" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_trusted_devices", {
    _enabled: parsed.data,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) return errorOf(error);
  if (!parsed.data) await forgetThisDevice();
  revalidatePath(SECURITY_PATH);
  return { ok: true };
}

export async function revokeTrustedDevice(id: string): Promise<SecurityResult> {
  if (!(await adminAccess(true))) return { ok: false, error: "denied" };
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "failed" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_trusted_device_revoke", {
    _id: parsed.data,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) return errorOf(error);
  if ((await currentDeviceId()) === parsed.data) await forgetThisDevice();
  revalidatePath(SECURITY_PATH);
  return { ok: true };
}
