"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2Icon, DownloadIcon, InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { INSTALL_GUIDES } from "./guides";
import { promptInstall, useInstallPlatform, useInstallPrompt, useStandalone } from "./install-prompt";
import { INSTALL_PLATFORMS, platformDevice, type InstallPlatform } from "./platform";
import { StepPicture } from "./step-picture";

const bold = (chunks: ReactNode) => <strong className="font-semibold text-ink">{chunks}</strong>;

/**
 * How to put Gradus on the home screen or in the dock (32.5), for the device
 * and browser the page is open in, the other guides one tap away. Where the
 * browser offers its own install button (Chrome, Edge, Samsung Internet),
 * "Install" presses it. Settings → Gradus as an app, the website's /aplikace
 * and the offer bar all show this.
 */
export function InstallGuide({ from, className }: { from: "settings" | "web" | "bar"; className?: string }) {
  const t = useTranslations("pwa.guide");
  const detected = useInstallPlatform();
  const standalone = useStandalone();
  const prompt = useInstallPrompt();
  const [chosen, setChosen] = useState<InstallPlatform | null>(null);
  const [answer, setAnswer] = useState<"dismissed" | null>(null);

  const fallback: InstallPlatform = "ios-safari";
  const platform: InstallPlatform =
    chosen ?? (detected && detected !== "unsupported" ? detected : fallback);
  const steps = INSTALL_GUIDES[platform];
  const device = platformDevice(platform);
  const own = detected === platform;

  const install = async () => {
    const outcome = await promptInstall(from === "bar" ? "prompt" : "guide");
    setAnswer(outcome === "dismissed" ? "dismissed" : null);
  };

  return (
    <div data-testid="install-guide" className={cn("flex flex-col gap-5", className)}>
      {(standalone || prompt.installedNow) && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-green/40 bg-green/10 p-3 text-sm text-ink"
        >
          <CheckCircle2Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-green" />
          {standalone ? t("standalone", { appName: APP_NAME }) : t("installed", { appName: APP_NAME })}
        </p>
      )}

      {!standalone && !prompt.installedNow && prompt.canInstall && (
        <div className="flex flex-col gap-2 rounded-xl border border-violet/40 bg-violet/10 p-3">
          <p className="text-sm text-ink">{t("installHint", { appName: APP_NAME })}</p>
          <Button onClick={install} className="self-start" data-testid="install-guide-button">
            <DownloadIcon aria-hidden />
            {t("install", { appName: APP_NAME })}
          </Button>
          {answer === "dismissed" && <p className="text-[13px] text-ink-muted">{t("dismissed")}</p>}
        </div>
      )}

      {detected === "unsupported" && !chosen && (
        <p className="flex items-start gap-2 rounded-xl border border-line bg-surface/60 p-3 text-sm text-ink-soft">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
          {t("unsupported", { appName: APP_NAME })}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <span id={`install-platforms-${from}`} className="text-[13px] font-medium text-ink-soft">
          {detected && detected !== "unsupported" ? t("other") : t("pick")}
        </span>
        <div role="radiogroup" aria-labelledby={`install-platforms-${from}`} className="flex flex-wrap gap-2">
          {INSTALL_PLATFORMS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={key === platform}
              onClick={() => setChosen(key)}
              className={cn(
                "min-h-11 cursor-pointer rounded-xl border px-3 text-[13px] outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                key === platform
                  ? "border-violet bg-violet/15 text-ink"
                  : "border-line text-ink-soft hover:border-line-strong hover:text-ink",
              )}
            >
              {t(`platforms.${key}.name`)}
              {key === detected && <span className="ml-1.5 text-ink-muted">· {t("yours")}</span>}
            </button>
          ))}
        </div>
      </div>

      <section aria-label={t(`platforms.${platform}.name`)} className="flex flex-col gap-4">
        {own && <p className="text-sm text-ink-soft">{t("detected", { name: t(`platforms.${platform}.name`) })}</p>}
        <ol className="flex flex-col gap-5">
          {steps.map((step, index) => (
            <li key={step.key} className="grid gap-3 sm:grid-cols-[1fr_minmax(0,14rem)] sm:items-center">
              <div className="flex items-start gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-violet/20 text-[13px] font-semibold text-violet">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-sm text-ink-soft">
                  {t.rich(`platforms.${platform}.steps.${step.key}`, { b: bold, appName: APP_NAME })}
                </p>
              </div>
              <StepPicture picture={step.picture} device={device} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
