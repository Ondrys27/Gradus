"use client";

import { Suspense, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { GradyDock } from "@/components/grady/grady-dock";
import { useSession, useUserSettings } from "@/features/account/queries";
import { ChatSync } from "@/features/chat/chat-sync";
import { useErrorScreenShown } from "@/features/errors/error-screen-state";
import { GameSessionStart } from "@/features/game/game-session-start";
import { ReportProvider } from "@/features/feedback/report-provider";
import { OnboardingGate } from "@/features/onboarding/onboarding-gate";
import { PresenceProvider } from "@/features/presence/presence-provider";
import { TrialNotice } from "@/features/plan/trial-notice";
import { PastDueNotice } from "@/features/subscription/past-due-notice";
import { InstallBar, PwaInstallTracker } from "@/features/pwa/install-bar";
import { TutorialHost } from "@/features/tutorial/tutorial-host";
import { AppGuide } from "@/features/tutorial/guide/app-guide";
import { useStage } from "@/features/tutorial/showcase/stage-store";
import { SearchProvider } from "@/features/search/search-provider";
import { AnalyticsProvider } from "@/lib/analytics/analytics-provider";
import { AppearanceSync } from "@/features/appearance/appearance-sync";
import { useAfterContent } from "@/lib/after-content";
import { PreviewBar } from "@/features/workers/preview/preview-bar";
import { BottomNav } from "./bottom-nav";
import { MotionSync } from "./motion-sync";
import { useBackTransition, useClearNavigatingOnArrival, usePendingHref } from "./nav-pending";
import { PageLockGuard } from "./page-lock-guard";
import { PrefetchHost } from "./prefetch/prefetch-host";
import { ScrollMemory } from "./scroll-memory";

/** The showcase (27.4) plays only on its stage account; nobody else downloads it. */
const ShowcaseHost = dynamic(
  () => import("@/features/tutorial/showcase/showcase-host").then((module) => module.ShowcaseHost),
  { ssr: false },
);
import { SectionGuard } from "./section-guard";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

/**
 * The app frame around every page. A client component on purpose: rendered
 * from the server layout, its nine siblings arrived as separate client
 * references, and whether their code was already in the browser changed the
 * tree React numbers useId by, so ids (the account menu, Grady's gradients,
 * every switch on the page) came out different from the server HTML on a
 * reload. As one client module the shell hydrates the same way every time.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // The error page has no Grady (the dock hides itself, the tutorial goes) and no
  // onboarding over it; the overlays of the frame close themselves.
  const errorShown = useErrorScreenShown();
  // Seeded from the server with the rest of the settings, so the first HTML
  // already has the width the user left the menu at.
  const sidebarCollapsed = useUserSettings().sidebar_collapsed;
  const stage = useSession().showcase === "stage";
  // A finished showcase closes the app behind its end card (nothing calls the server any more).
  const curtain = useStage((state) => state.curtain);
  // A menu click answers at once: while the next page is on its way the old
  // page fades out under the skeleton of the new one (globals.css → Motion).
  useClearNavigatingOnArrival();
  // Back in the browser plays the change of section the other way (35.2).
  useBackTransition();
  const navigating = usePendingHref() !== null;
  // Grady, chat and the install tracker connect once the first page is on screen (35.1).
  const background = useAfterContent();
  if (stage && curtain) return <ShowcaseHost />;
  return (
    <PresenceProvider>
      <SearchProvider>
        <ReportProvider>
          <div
            data-app-shell=""
            data-sidebar={sidebarCollapsed ? "collapsed" : "expanded"}
            className="min-h-dvh pl-(--app-sidebar-width) transition-[padding-left] duration-(--motion-base) ease-(--ease-standard) motion-reduce:transition-none"
          >
            <Sidebar />
            <div className="flex min-h-dvh min-w-0 flex-col">
              <PreviewBar />
              <TopBar />
              <main
                data-navigating={navigating ? "" : undefined}
                data-vt-name="app-main"
                className="mx-auto w-full max-w-6xl flex-1 pt-6 pr-[max(--spacing(4),env(safe-area-inset-right))] pb-[calc(12px+64px+32px+env(safe-area-inset-bottom))] pl-[max(--spacing(4),env(safe-area-inset-left))] md:pr-[max(--spacing(8),env(safe-area-inset-right))] md:pl-8 md:pt-8 md:pb-28"
              >
                <TrialNotice />
                <PastDueNotice />
                {!errorShown && <InstallBar />}
                <SectionGuard>{children}</SectionGuard>
              </main>
            </div>
            <BottomNav />
            {background && <GradyDock />}
            <GameSessionStart />
            <AppearanceSync />
            <MotionSync />
            {!errorShown && <OnboardingGate />}
            {!errorShown && !stage && <TutorialHost />}
            {!errorShown && !stage && (
              <Suspense>
                <AppGuide />
              </Suspense>
            )}
            {stage && <ShowcaseHost />}
            <AnalyticsProvider />
            {background && <ChatSync />}
            {background && <PwaInstallTracker />}
            <PageLockGuard />
            <ScrollMemory />
            {background && <PrefetchHost />}
          </div>
        </ReportProvider>
      </SearchProvider>
    </PresenceProvider>
  );
}
