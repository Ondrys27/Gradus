"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { DownloadIcon, ExternalLinkIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Segmented } from "@/features/finance/segmented";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import { MOTION_S } from "@/lib/motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { AddressCopy } from "./address-copy";
import type { AiClientKey } from "./client-keys";
import { clientGuide, type ConnectPlatform } from "./clients";
import { defaultPlatform, platformsOf } from "./logic";
import { StepPictureView } from "./pictures";
import type { AiConnectReason } from "./request";

/**
 * The steps for one AI on one device (38.2, screen c): tabs for the devices
 * the service has a guide for (opened on the one at hand), the steps with
 * their drawings, the server address with Copy and the way in: "Open
 * settings" (a direct link, prefilled where the service documents it) or
 * "Install in …" (a one-click link). Below, while a connection is awaited,
 * two pulses travel a line. The guides themselves are data in `clients/`.
 */
export function ClientGuide({
  clientKey,
  serverUrl,
  reason,
  waiting,
  className,
}: {
  clientKey: AiClientKey | "other";
  serverUrl: string;
  reason: AiConnectReason;
  /** Show "Waiting for the connection…" under the steps (the window polls). */
  waiting?: boolean;
  className?: string;
}) {
  const t = useTranslations("mcp.connect.guide");
  const tClients = useTranslations("mcp.clients");
  const client = useMemo(() => clientGuide(clientKey), [clientKey]);
  const platforms = platformsOf(client);
  const [platform, setPlatform] = useState<ConnectPlatform>(client.fallbackPlatform);
  useEffect(() => {
    setPlatform(defaultPlatform(client, navigator.userAgent));
  }, [client]);
  const guide = client.platforms[platform] ?? client.platforms[platforms[0]];
  const name = tClients(`${client.key}.name`);
  const panelId = (value: ConnectPlatform) => `ai-guide-${client.key}-${value}`;

  // Every step of the guide that comes on screen counts once per platform.
  useEffect(() => {
    if (!guide) return;
    guide.steps.forEach((_, index) =>
      track("ai_connect", { reason, action: "step", client: clientKey, platform, index }),
    );
  }, [guide, clientKey, platform, reason]);

  if (!guide) return null;
  const openUrl = guide.prefillLink ? guide.prefillLink(serverUrl, APP_NAME) : guide.settingsUrl;
  const installUrl = guide.installLink?.(serverUrl, APP_NAME);

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {platforms.length > 1 && (
        <Segmented
          label={t("platformLabel", { client: name })}
          value={platform}
          options={platforms.map((value) => ({
            value,
            label: tClients(`${client.key}.platforms.${value}.label`),
          }))}
          onChange={setPlatform}
          panelId={panelId}
        />
      )}
      <ol
        key={platform}
        id={panelId(platform)}
        role={platforms.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={platforms.length > 1 ? `tab-${platform}` : undefined}
        data-stagger=""
        className={cn("grid gap-3", guide.steps.length > 3 && "sm:grid-cols-2")}
      >
        {guide.steps.map((step, index) => (
          <li key={step.key} className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas-deep/40 p-3">
            <div aria-hidden>
              <StepPictureView picture={step.picture} serverUrl={serverUrl} />
            </div>
            <p className="text-sm text-ink">
              <span className="mr-1.5 font-semibold text-violet">{index + 1}.</span>
              {tClients(`${client.key}.platforms.${platform}.steps.${step.key}`, { appName: APP_NAME })}
            </p>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">{t("addressTitle")}</p>
        <AddressCopy serverUrl={serverUrl} />
      </div>

      {(openUrl || installUrl) && serverUrl && (
        <div className="flex flex-wrap gap-2">
          {installUrl && (
            <a
              href={installUrl}
              className={buttonVariants({ variant: "default" })}
              data-testid="ai-guide-install"
              onClick={() => track("ai_connect", { reason, action: "opened", client: clientKey, platform })}
            >
              <DownloadIcon aria-hidden data-icon="inline-start" />
              {t("install", { client: name })}
            </a>
          )}
          {openUrl && (
            <a
              href={openUrl}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: installUrl ? "secondary" : "default" })}
              data-testid="ai-guide-open"
              onClick={() => track("ai_connect", { reason, action: "opened", client: clientKey, platform })}
            >
              {t("open")}
              <ExternalLinkIcon aria-hidden data-icon="inline-end" />
            </a>
          )}
        </div>
      )}

      <p className="text-xs text-ink-muted">{tClients(`${client.key}.note`)}</p>

      {waiting && <Waiting client={name} />}
    </div>
  );
}

/** "Waiting for the connection…": two pulses along a line, until the grant appears. */
function Waiting({ client }: { client: string }) {
  const t = useTranslations("mcp.connect.guide");
  const reduceMotion = useReducedMotionSafe();
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-2xl border border-teal/30 bg-teal/5 px-3 py-2.5 text-sm text-ink-soft"
    >
      <span aria-hidden className="relative block h-2 w-12 shrink-0 overflow-hidden rounded-full bg-line">
        {[0, 1].map((index) => (
          <motion.span
            key={index}
            className={cn("absolute top-0 left-0 block size-2 rounded-full", index === 0 ? "bg-violet" : "bg-teal")}
            animate={reduceMotion ? { x: index === 0 ? 12 : 28 } : { x: index === 0 ? [0, 40] : [40, 0] }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { duration: MOTION_S.count, repeat: Infinity, repeatDelay: 1, ease: "easeInOut", delay: index * 0.8 }
            }
          />
        ))}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-ink">{t("waiting")}</span>
        <span className="text-xs">{t("waitingHint", { client, appName: APP_NAME })}</span>
      </span>
    </div>
  );
}

