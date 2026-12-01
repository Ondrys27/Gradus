import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StatusPill } from "@/components/ui/status-pill";
import { TRUSTED_DEVICE_DAYS } from "@/features/admin/access";
import { splitBrowserLabel } from "@/features/admin/client-info";
import { ADMIN_FORMAT_SETTINGS } from "@/features/admin/format-metric";
import { adminCan, adminCanNow } from "@/features/admin/roles";
import { logAdminAction } from "@/features/admin/server/audit";
import { requireAdmin } from "@/features/admin/server/guard";
import { peopleNamer } from "@/features/admin/server/people";
import {
  currentDeviceId,
  loadTrustedDevices,
  trustedDevicesEnabled,
} from "@/features/admin/server/trusted-devices";
import { AdminCard, AdminEmpty } from "@/features/admin/ui/blocks";
import { AdminPageBar } from "@/features/admin/ui/page-bar";
import { RevokeDeviceButton, TrustedDevicesSwitch } from "@/features/admin/ui/security-controls";
import { StepUpCard } from "@/features/admin/ui/step-up-card";
import { formatDateTime } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.security");
  return { title: t("title") };
}

const when = (iso: string | null) => (iso ? formatDateTime(new Date(iso), ADMIN_FORMAT_SETTINGS) : "–");

/**
 * Administration → Settings → Security (step 32.4): "Trust this device for 7
 * days" at the sign-in, off by default and switched only by the owner (with
 * the code); the live trusted devices, everyone their own, the owner all of
 * them, each removable. docs/admin-roles.md has the rules.
 */
export default async function AdminSecurityPage() {
  const context = await requireAdmin();
  await logAdminAction(context, "view", "security");
  const owner = adminCan(context, "editAdminSecurity");
  const [t, tBrowser, tDevice, enabled, devices, current] = await Promise.all([
    getTranslations("admin.security"),
    getTranslations("admin.browser"),
    getTranslations("admin.device"),
    trustedDevicesEnabled(),
    loadTrustedDevices(owner ? "all" : { userId: context.userId }),
    currentDeviceId(),
  ]);
  const nameOf = await peopleNamer(devices.map((device) => device.userId));
  const labelOf = (label: string | null) => {
    const parts = splitBrowserLabel(label);
    if (!parts) return t("unknownDevice");
    const browser = tBrowser.has(parts.browser) ? tBrowser(parts.browser) : parts.browser;
    const device = tDevice.has(parts.device) ? tDevice(parts.device) : parts.device;
    return `${browser} · ${device}`;
  };

  return (
    <>
      <AdminPageBar title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-4">
        {owner && !adminCanNow(context, "editAdminSecurity") && <StepUpCard reason={t("stepUp.reason")} />}
        <AdminCard
          id="duveryhodna-zarizeni"
          title={t("switchTitle", { days: TRUSTED_DEVICE_DAYS })}
          description={t("switchDescription", { days: TRUSTED_DEVICE_DAYS })}
        >
          <TrustedDevicesSwitch enabled={enabled} readOnly={!adminCanNow(context, "editAdminSecurity")} />
          <p className="mt-3 text-xs text-ink-muted">{t("sensitive")}</p>
        </AdminCard>
        <AdminCard title={owner ? t("listTitleAll") : t("listTitle")} description={t("listDescription")}>
          {devices.length === 0 ? (
            <AdminEmpty hint={t("empty")} />
          ) : (
            <ul className="flex flex-col divide-y divide-line" data-testid="trusted-devices">
              {devices.map((device) => {
                const label = labelOf(device.label);
                const mine = device.userId === context.userId;
                return (
                  <li key={device.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
                    <span className="flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 text-ink">
                        {label}
                        {device.id === current && <StatusPill tone="teal">{t("thisDevice")}</StatusPill>}
                        {owner && !mine && <span className="text-ink-soft">{nameOf(device.userId)}</span>}
                      </span>
                      <span className="text-xs text-ink-muted tabular-nums">
                        {t("dates", {
                          created: when(device.createdAt),
                          expires: when(device.expiresAt),
                          used: when(device.lastUsedAt),
                        })}
                      </span>
                    </span>
                    {(mine || adminCanNow(context, "editAdminSecurity")) && (
                      <RevokeDeviceButton id={device.id} label={label} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>
      </div>
    </>
  );
}
