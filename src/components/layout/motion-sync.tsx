"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useMotionSetting } from "@/features/appearance/motion-setting";
import { useSession } from "@/features/account/queries";
import { useAfterContent } from "@/lib/after-content";
import { applyMotionLevel, isMotionLevel, MOTION_COOKIE } from "@/lib/motion-preference";
import { WEAK_DEVICE_KEY, writeStartCookie } from "./app-start";

const OFFER_KEY = "gradus.motion.offer";

/**
 * Keeps the page in the person's level of motion (35.2): reads the choice
 * (motion-setting.ts) and applies it to <html>, renews the cookie that says
 * the app is open (so the start plays again only after half an hour away),
 * and, once per device, offers the subtle level when the start of the app
 * could not keep 40 frames a second (app-start.tsx noted it).
 */
export function MotionSync() {
  const { level, setLevel } = useMotionSetting();
  const session = useSession();
  const ready = useAfterContent();
  const [offer, setOffer] = useState(false);

  useEffect(() => {
    writeStartCookie();
  }, []);

  useEffect(() => {
    if (!ready || level !== "full" || session.showcase === "stage") return;
    try {
      const weak = window.localStorage.getItem(WEAK_DEVICE_KEY);
      const answered = window.localStorage.getItem(OFFER_KEY);
      if (weak && !answered) setOffer(true);
    } catch {
      // Private mode: nothing noted, nothing to offer.
    }
  }, [ready, level, session.showcase]);

  if (!offer) return null;
  const answer = (accept: boolean) => {
    try {
      window.localStorage.setItem(OFFER_KEY, accept ? "reduced" : "kept");
      window.localStorage.removeItem(WEAK_DEVICE_KEY);
    } catch {
      // nothing to keep
    }
    if (accept) setLevel("reduced");
    setOffer(false);
  };
  return <MotionOffer onAccept={() => answer(true)} onDismiss={() => answer(false)} />;
}

/**
 * The administration has no account settings of its own: it follows the
 * cookie this device wrote in the app, and keeps the start's cookie alive.
 */
export function AdminMotionSync() {
  useEffect(() => {
    writeStartCookie();
    const level = document.cookie
      .split("; ")
      .find((entry) => entry.startsWith(`${MOTION_COOKIE}=`))
      ?.slice(MOTION_COOKIE.length + 1);
    if (isMotionLevel(level)) applyMotionLevel(level);
  }, []);
  return null;
}

/** A small card at the bottom left (the bottom right is Grady's). */
function MotionOffer({ onAccept, onDismiss }: { onAccept: () => void; onDismiss: () => void }) {
  const t = useTranslations("settings.gameplay.motionOffer");
  return (
    <div
      role="status"
      data-reveal=""
      data-testid="motion-offer"
      className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-[calc(var(--app-sidebar-width)+16px)] z-nav w-[min(100vw-32px,360px)] rounded-2xl border border-line-strong bg-surface p-4 shadow-popover md:bottom-6"
    >
      <p className="text-sm font-semibold text-ink">{t("title")}</p>
      <p className="mt-1 text-sm text-ink-soft">{t("text")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={onAccept}>
          {t("accept")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t("dismiss")}
        </Button>
      </div>
    </div>
  );
}
