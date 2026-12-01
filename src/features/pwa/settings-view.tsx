"use client";

import { useTranslations } from "next-intl";
import { StatusPill } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import { SettingRow, SettingsPage, SettingsSection } from "@/features/settings/ui";
import { APP_NAME } from "@/lib/constants";
import { InstallGuide } from "./install-guide";

/**
 * Settings → Gradus as an app (32.5): how to put it on the home screen or
 * in the dock for this device (the other guides one tap away), and the
 * place for notifications on the phone, which come later on their own.
 */
export function InstallSettingsView() {
  const t = useTranslations("settings");
  const tPwa = useTranslations("pwa.settings");
  return (
    <SettingsPage
      title={t("groups.install.title", { appName: APP_NAME })}
      description={t("groups.install.description")}
    >
      <SettingsSection
        id="settings-install-app"
        title={tPwa("install.title")}
        description={tPwa("install.description", { appName: APP_NAME })}
      >
        <div data-tutorial="settings-install-app">
          <InstallGuide from="settings" />
        </div>
      </SettingsSection>

      <SettingsSection title={tPwa("notifications.title")}>
        <SettingRow
          id="settings-phone-notifications"
          label={tPwa("notifications.label")}
          hint={tPwa("notifications.hint")}
          data-tutorial="settings-phone-notifications"
        >
          <span className="flex items-center gap-3 md:justify-end">
            <StatusPill tone="neutral">{tPwa("notifications.soon")}</StatusPill>
            <Switch id="settings-phone-notifications" checked={false} disabled />
          </span>
        </SettingRow>
      </SettingsSection>
    </SettingsPage>
  );
}
