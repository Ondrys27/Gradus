"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DownloadIcon, SmartphoneIcon } from "lucide-react";
import { useTimeZone, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useSession } from "@/features/account/queries";
import { isRunning } from "@/features/tutorial/engine";
import { useGuide } from "@/features/tutorial/guide/guide-store";
import { useTutorialState } from "@/features/tutorial/queries";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import {
  promptInstall,
  reportLaunchInstall,
  useInstallPlatform,
  useInstallPrompt,
  useIsPhoneDevice,
  useStandalone,
} from "./install-prompt";
import { InstallGuide } from "./install-guide";
import {
  dayKeyIn,
  markInstalled,
  markOffered,
  neverOffer,
  offerBlock,
  OFFER_STORAGE_KEY,
  parseOfferState,
  recordDay,
  snoozeOffer,
  type OfferState,
} from "./offer";

function readOffer(): OfferState {
  try {
    return parseOfferState(localStorage.getItem(OFFER_STORAGE_KEY));
  } catch {
    return parseOfferState(null);
  }
}

function writeOffer(state: OfferState) {
  try {
    localStorage.setItem(OFFER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage off: the offer simply never reaches its third day.
  }
}

/**
 * "Add Gradus to your home screen" (32.5): a quiet bar above the content,
 * once, on a phone, after the third day of use (offer.ts), never in the
 * tutorial or a guide and never in the installed app. Install presses the
 * browser's own button where there is one, otherwise "How" opens the guide.
 * "Not now" asks again in 30 days, "Don't offer again" never. On a
 * computer only Settings → Gradus as an app offers it.
 */
export function InstallBar() {
  const t = useTranslations("pwa.bar");
  const timeZone = useTimeZone() ?? "Europe/Prague";
  const phone = useIsPhoneDevice();
  const standalone = useStandalone();
  const platform = useInstallPlatform();
  const prompt = useInstallPrompt();
  const { showcase } = useSession();
  const tutorialState = useTutorialState();
  const guideRuns = useGuide((state) => state.run !== null);
  const tutorial = isRunning(tutorialState.state) || guideRuns || showcase === "stage";
  const [offer, setOffer] = useState<OfferState | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const today = useMemo(() => dayKeyIn(new Date(), timeZone), [timeZone]);

  // Every day the app is opened on this device counts.
  useEffect(() => {
    const next = recordDay(readOffer(), today);
    writeOffer(next);
    setOffer(next);
  }, [today]);

  const block = offer ? offerBlock(offer, { today, phone, standalone, tutorial }) : "loading";
  const show = block === null && !prompt.installedNow;

  useEffect(() => {
    if (!show || !offer) return;
    const { state, first } = markOffered(offer, today);
    if (!first) return;
    writeOffer(state);
    setOffer(state);
    track("pwa_prompt_shown", { platform: platform ?? "unsupported", can_install: prompt.canInstall });
  }, [show, offer, today, platform, prompt.canInstall]);

  if (!show) return null;

  const answer = (next: OfferState) => {
    writeOffer(next);
    setOffer(next);
  };

  return (
    <section
      data-testid="install-bar"
      aria-label={t("title", { appName: APP_NAME })}
      className="mb-6 flex flex-col gap-3 rounded-card border border-line bg-surface/60 p-3"
    >
      <div className="flex items-start gap-3">
        <SmartphoneIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-violet" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-sm font-semibold text-ink">{t("title", { appName: APP_NAME })}</h2>
          <p className="text-[13px] leading-5 text-ink-soft">{t("text")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {prompt.canInstall ? (
          <Button size="sm" onClick={() => void promptInstall("prompt")}>
            <DownloadIcon aria-hidden />
            {t("install")}
          </Button>
        ) : (
          <Button size="sm" onClick={() => setGuideOpen(true)}>
            {t("guide")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => answer(snoozeOffer(offer ?? readOffer(), today))}>
          {t("later")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => answer(neverOffer(offer ?? readOffer()))}>
          {t("never")}
        </Button>
      </div>
      <ResponsiveDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={t("guideTitle", { appName: APP_NAME })}
        closeLabel={t("close")}
        className="md:w-[min(100vw-32px,560px)]"
      >
        <InstallGuide from="bar" />
      </ResponsiveDialog>
    </section>
  );
}

/**
 * Measures installs once (pwa_installed): from the bar, the guide or the
 * browser's own button while the app was open, or, where the browser says
 * nothing (iOS), the first start as the installed app on this device.
 */
export function PwaInstallTracker() {
  const standalone = useStandalone();
  const platform = useInstallPlatform();
  const { installed } = useInstallPrompt();

  useEffect(() => {
    if (!standalone) return;
    const state = readOffer();
    if (state.installed) return;
    writeOffer(markInstalled(state));
    reportLaunchInstall();
  }, [standalone]);

  // Each install is measured once; the id changes with every new one.
  const measured = useRef(0);
  useEffect(() => {
    if (!installed || installed.id === measured.current) return;
    measured.current = installed.id;
    writeOffer(markInstalled(readOffer()));
    track("pwa_installed", { platform: platform ?? "unsupported", via: installed.via });
  }, [installed, platform]);

  return null;
}
