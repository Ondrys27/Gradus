"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/features/settings/ui";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import type { AiChoiceKey, AiClientKey } from "./client-keys";
import { ClientGuide } from "./client-guide";
import { ClientTiles } from "./client-tiles";

/**
 * Settings → Connected apps keeps the same two screens as the window (38.2):
 * the tiles, and under the chosen one the steps for this device. "I don't
 * use an AI" here just says where Grady is.
 */
export function ConnectGuideSection({ serverUrl }: { serverUrl: string }) {
  const t = useTranslations("settings.mcpGuide");
  const tConnect = useTranslations("mcp.connect");
  const [choice, setChoice] = useState<AiChoiceKey | null>(null);
  const client: AiClientKey | "other" | null = choice && choice !== "none" ? choice : null;
  return (
    <SettingsSection id="settings-mcp-steps" title={t("title")} description={t("description")}>
      <div data-tutorial="apps-connect-steps" className="flex flex-col gap-4 py-4 first:pt-0">
        <ClientTiles
          onPick={(next) => {
            setChoice(next);
            track("ai_connect", { reason: "settings", action: next === "none" ? "none" : "client", client: next });
          }}
        />
        {choice === "none" && <p className="text-sm text-ink-soft">{tConnect("none.text", { appName: APP_NAME })}</p>}
        {client && <ChosenGuide client={client} serverUrl={serverUrl} onBack={() => setChoice(null)} />}
      </div>
    </SettingsSection>
  );
}

function ChosenGuide({
  client,
  serverUrl,
  onBack,
}: {
  client: AiClientKey | "other";
  serverUrl: string;
  onBack: () => void;
}) {
  const tConnect = useTranslations("mcp.connect");
  const tClients = useTranslations("mcp.clients");
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink">
          {tConnect("guide.title", { client: tClients(`${client}.name`) })}
        </h3>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {tConnect("back")}
        </Button>
      </div>
      <ClientGuide clientKey={client} serverUrl={serverUrl} reason="settings" />
    </div>
  );
}
