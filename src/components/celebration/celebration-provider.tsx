"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog } from "@base-ui/react/dialog";
import dynamic from "next/dynamic";
import { useErrorScreenShown } from "@/features/errors/error-screen-state";
import { whenIdle } from "@/lib/idle";
import { setCelebrationOpen } from "./celebration-state";

const loadCard = () => import("./celebration-card");

/** The card and canvas-confetti stay out of the first load; fetched when idle. */
const CelebrationCard = dynamic(() => loadCard().then((module) => module.CelebrationCard), {
  ssr: false,
});

export type CelebrationOptions = {
  title: string;
  subtitle?: string;
  /** A reward the user promised themselves, already worded ("Your reward: …"). */
  reward?: string;
  /** XP awarded; the +XP badge is hidden when missing or zero. */
  xp?: number;
  /** A level-up: a shield with this number instead of the trophy. */
  level?: number;
  /** What the level unlocked, shown as cards. */
  rewards?: CelebrationReward[];
  /**
   * Whether the sound plays. Missing = the person's setting
   * (`user_settings.sound_enabled`); the website passes what its visitor chose.
   */
  sound?: boolean;
};

export type CelebrationReward = { key: string; name: string; description: string; icon: string };

type QueuedCelebration = CelebrationOptions & { id: number };

const CelebrationContext = createContext<((options: CelebrationOptions) => void) | null>(null);

/**
 * Full-screen celebration for big moments only (won deal, finished milestone, level up).
 * Small wins get a small animation in place, not this.
 */
export function useCelebration() {
  const celebrate = useContext(CelebrationContext);
  if (!celebrate) throw new Error("useCelebration must be used inside <CelebrationProvider>");
  return { celebrate };
}

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueuedCelebration[]>([]);
  const nextId = useRef(0);
  // While an error page is shown the celebration waits (queue kept), never over it.
  const errorShown = useErrorScreenShown();
  const current = errorShown ? null : (queue[0] ?? null);

  // Keep the last card on screen while the dialog fades out.
  const [shown, setShown] = useState<QueuedCelebration | null>(null);
  if (current && current !== shown) setShown(current);

  const celebrate = useCallback((options: CelebrationOptions) => {
    setQueue((q) => [...q, { ...options, id: nextId.current++ }]);
  }, []);

  const dismiss = useCallback(() => setQueue((q) => q.slice(1)), []);

  useEffect(() => whenIdle(loadCard), []);
  useEffect(() => setCelebrationOpen(current !== null), [current]);

  return (
    <CelebrationContext.Provider value={celebrate}>
      {children}
      <Dialog.Root
        open={current !== null}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
        disablePointerDismissal
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-celebration max-md:bg-canvas/85 bg-canvas/75 md:backdrop-blur-md transition-opacity duration-(--motion-base) data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup
            initialFocus={false}
            className="fixed inset-0 z-celebration grid place-items-center overflow-y-auto p-4 outline-none transition-opacity duration-(--motion-base) data-ending-style:opacity-0"
          >
            {shown && <CelebrationCard key={shown.id} {...shown} onContinue={dismiss} />}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </CelebrationContext.Provider>
  );
}
