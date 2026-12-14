"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useMotionSetting } from "@/features/appearance/motion-setting";
import { useSession } from "@/features/account/queries";
import { useAfterContent } from "@/lib/after-content";
import { applyMotionLevel, isMotionLevel, MOTION_COOKIE, START_COOKIE } from "@/lib/motion-preference";
import { WEAK_DEVICE_KEY, writeStartCookie } from "./app-start";

const OFFER_KEY = "gradus.motion.offer";
/** How often an open app renews the cookie of the start, so half an hour counts from leaving. */
const START_RENEW_MS = 60_000;

/**
 * Keeps the cookie that says the app is open alive while it is (35.2): it
 * lasts 30 minutes from its last write, so it is renewed every minute while
 * the tab is shown and once more when the tab is hidden or left (only while
 * it is still there: signing out deletes it, and the next account starts with
 * the mark). Written only once, it ran out after half an hour of work and a
 * reload in the middle of the day played the start again.
 */
function useStartCookie() {
  useEffect(() => {
    writeStartCookie();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") writeStartCookie();
    }, START_RENEW_MS);
    const onLeave = () => {
      if (document.cookie.split("; ").some((entry) => entry.startsWith(`${START_COOKIE}=`))) writeStartCookie();
    };
    document.addEventListener("visibilitychange", onLeave);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onLeave);
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);
}

/**
 * Keeps the page in the person's level of motion (35.2): reads the choice
 * (motion-setting.ts) and applies it to <html>, renews the cookie that says
 * the app is open (so the start plays again only after half an hour away),
 * and, once per device, offers the subtle level on the dashboard when the
 * start of the app could not keep 40 frames a second (app-start.tsx noted it).
 */
export function MotionSync() {
  const { level, setLevel } = useMotionSetting();
  const session = useSession();
  const ready = useAfterContent();
  const pathname = usePathname();
  // Only on the dashboard: elsewhere the bottom left is taken by the section's
  // own notices (Undo of a note in the bin), which the card covered.
  const onDashboard = pathname === "/app";
  const [offer, setOffer] = useState(false);
  useStartCookie();

  useEffect(() => {
    if (!ready || !onDashboard || level !== "full" || session.showcase === "stage") return;
    try {
      const weak = window.localStorage.getItem(WEAK_DEVICE_KEY);
      const answered = window.localStorage.getItem(OFFER_KEY);
      if (weak && !answered) setOffer(true);
    } catch {
      // Private mode: nothing noted, nothing to offer.
    }
  }, [ready, onDashboard, level, session.showcase]);

  if (!offer || !onDashboard) return null;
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
  useStartCookie();
  useEffect(() => {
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
