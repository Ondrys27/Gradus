"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftIcon, CheckIcon, CopyIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { useSession } from "@/features/account/queries";
import { track } from "@/lib/analytics/client";
import { isAnimationsEnabled } from "@/lib/animation-preference";
import { APP_NAME } from "@/lib/constants";
import { EASE, MOTION_S, SPRING, TRANSITION } from "@/lib/motion";
import { useIsPhone, useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { canonicalResource } from "../address";
import { ClaudeLinkIllustration } from "../link-illustration";
import { useConnectedApps, useExtendAppSpace, type ConnectedApp } from "../queries";
import type { AiChoiceKey, AiClientKey } from "./client-keys";
import { ClientGuide } from "./client-guide";
import { ClientTiles } from "./client-tiles";
import { AI_CLIENTS } from "./clients";
import {
  clientOfName,
  connectionAppeared,
  extendOffers,
  startScreen,
  TRY_PROMPTS,
  type ConnectScreen,
  type LiveGrant,
} from "./logic";
import type { AiConnectRequest } from "./request";
import { TypedExample, WhyBenefits } from "./why-scene";

/**
 * "Connect Gradus with your AI" (38.2): full screen on a phone, a large
 * dialog on a computer. Why (three benefits and one example that types
 * itself) → which AI (tiles) → the steps for it on this device, and the
 * window notices on its own when the connection appears (a new row in
 * mcp_grants, or an existing one let into the company) and celebrates with
 * three things to try. An account that already has a connection and just
 * added or joined a company is offered "Let Claude into X too" with one
 * click instead of the steps again.
 */
export function AiConnectWindow({
  request,
  onClose,
}: {
  request: AiConnectRequest;
  onClose: () => void;
}) {
  const t = useTranslations("mcp.connect");
  const tClients = useTranslations("mcp.clients");
  const tSettings = useTranslations("mcp.settings");
  const tLevels = useTranslations("mcp.consent.levels");
  const isPhone = useIsPhone();
  const reduceMotion = useReducedMotionSafe();
  const { user, spaces } = useSession();
  const { reason, spaceId } = request;
  const spaceName =
    spaceId === null
      ? null
      : spaceId === user.id
        ? tSettings("ownCompany")
        : (spaces.find((space) => space.spaceId === spaceId)?.companyName ?? tSettings("company"));

  const [serverUrl, setServerUrl] = useState("");
  useEffect(() => {
    setServerUrl(canonicalResource(window.location.origin));
  }, []);

  // The connections when the window opened: the baseline a new one is noticed against.
  const [screen, setScreen] = useState<ConnectScreen>("none");
  const [client, setClient] = useState<AiClientKey | "other" | null>(null);
  const [outcome, setOutcome] = useState<{ kind: "connected" | "extended"; grant: LiveGrant } | null>(null);
  const baseline = useRef<LiveGrant[] | null>(null);
  const apps = useConnectedApps({ poll: screen === "guide" || screen === "extend" || screen === "pick" });
  const grants: LiveGrant[] | null = useMemo(
    () => (apps.data ? apps.data.map(toLive) : null),
    [apps.data],
  );

  useEffect(() => {
    if (!grants || baseline.current) return;
    baseline.current = grants;
    const first = startScreen(reason, grants, spaceId);
    setScreen(first);
    track("ai_connect", { reason, action: "shown" });
  }, [grants, reason, spaceId]);

  // A connection that appeared while the window was open.
  useEffect(() => {
    if (!grants || !baseline.current || outcome) return;
    if (screen === "why" || screen === "none") return;
    const appeared = connectionAppeared(baseline.current, grants, spaceId);
    if (!appeared) return;
    const known = baseline.current.some((grant) => grant.id === appeared.id);
    setOutcome({ kind: known ? "extended" : "connected", grant: appeared });
    setScreen("done");
    track("ai_connect", {
      reason,
      action: known ? "extended" : "connected",
      client: choiceOf(appeared.clientName),
    });
  }, [grants, outcome, reason, screen, spaceId]);

  const extend = useExtendAppSpace();
  const offers = useMemo(() => extendOffers(grants ?? [], spaceId), [grants, spaceId]);

  function later() {
    track("ai_connect", { reason, action: "later", ...(client ? { client } : {}) });
    onClose();
  }

  function pick(choice: AiChoiceKey) {
    track("ai_connect", { reason, action: "client", client: choice });
    if (choice === "none") {
      track("ai_connect", { reason, action: "none" });
      setScreen("none");
      return;
    }
    setClient(choice);
    setScreen("guide");
  }

  function letIn(grant: LiveGrant) {
    if (!spaceId) return;
    extend.mutate(
      { id: grant.id, spaceId },
      {
        onSuccess: () => {
          setOutcome({ kind: "extended", grant });
          setScreen("done");
          track("ai_connect", { reason, action: "extended", client: choiceOf(grant.clientName) });
        },
      },
    );
  }

  const clientName = client ? tClients(`${client}.name`) : null;
  // The done screen names the client by its tile when it is one of ours, else as it named itself.
  const outcomeChoice = outcome ? choiceOf(outcome.grant.clientName) : null;
  const outcomeName =
    outcome && outcomeChoice && outcomeChoice !== "other" && outcomeChoice !== "none"
      ? tClients(`${outcomeChoice}.name`)
      : (outcome?.grant.clientName ?? null);

  const title =
    screen === "pick"
      ? t("pick.title")
      : screen === "guide" && clientName
        ? t("guide.title", { client: clientName })
        : screen === "extend" && offers[0]
          ? t("extend.title", { client: offers[0].clientName, name: spaceName ?? "" })
          : screen === "done"
            ? t("done.title")
            : screen === "none"
              ? t("none.title")
              : t("title", { appName: APP_NAME });

  const back =
    screen === "pick" && (reason === "signup" || reason === "company" || reason === "invite")
      ? () => setScreen(offers.length ? "extend" : "why")
      : screen === "guide"
        ? () => setScreen("pick")
        : null;

  const loading = screen === "none" && !baseline.current;

  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next) later();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          data-capture-ignore=""
          className="fixed inset-0 z-overlay bg-canvas/85 transition-opacity duration-(--motion-base) data-ending-style:opacity-0 data-starting-style:opacity-0 md:backdrop-blur-sm"
        />
        <Dialog.Popup
          data-capture-ignore=""
          data-testid="ai-connect-window"
          data-screen={screen}
          initialFocus={false}
          className={cn(
            "fixed z-overlay flex flex-col overflow-hidden bg-surface outline-none",
            isPhone
              ? "inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
              : "top-1/2 left-1/2 max-h-[min(92dvh,820px)] w-[min(100vw-32px,880px)] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-line-strong shadow-popover",
            "transition-[opacity,scale] duration-(--motion-slow) ease-(--ease-enter) data-ending-style:scale-95 data-ending-style:opacity-0 data-ending-style:duration-(--motion-fast) data-ending-style:ease-(--ease-exit) data-starting-style:scale-95 data-starting-style:opacity-0",
          )}
        >
          {/* A soft glow at the top, in the brand's two colours. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(60%_80%_at_20%_0%,var(--color-violet)/18%,transparent_70%),radial-gradient(50%_70%_at_85%_0%,var(--color-teal)/14%,transparent_70%)]"
          />

          <header className="relative flex shrink-0 items-center gap-2 px-4 pt-4 sm:px-8 sm:pt-6">
            {back ? (
              <button
                type="button"
                onClick={back}
                aria-label={t("back")}
                className="-ml-2 grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 mouse:size-9"
              >
                <ArrowLeftIcon aria-hidden className="size-5" />
              </button>
            ) : (
              <span className="size-2 rounded-full bg-teal shadow-glow" aria-hidden />
            )}
            <Dialog.Title className="min-w-0 flex-1 truncate text-base font-semibold text-ink sm:text-lg">
              {title}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("close")}
              className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 mouse:size-9"
            >
              <XIcon aria-hidden className="size-5" />
            </Dialog.Close>
          </header>

          <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={screen}
                initial={reduceMotion ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -12, transition: TRANSITION.exit }}
                transition={TRANSITION.enter}
                className="flex flex-col gap-6"
              >
                {loading && (
                  <div className="grid h-40 place-items-center text-ink-muted">
                    <LoaderCircleIcon aria-hidden className="size-6 animate-spin motion-reduce:animate-none" />
                  </div>
                )}

                {screen === "why" && (
                  <>
                    <p className="max-w-2xl text-base text-ink-soft sm:text-lg">
                      {t("why.lead", { appName: APP_NAME })}
                    </p>
                    <WhyBenefits />
                    <TypedExample />
                  </>
                )}

                {screen === "extend" && (
                  <>
                    <p className="max-w-2xl text-sm text-ink-soft sm:text-base">{t("extend.text")}</p>
                    <ul className="flex flex-col gap-3" data-stagger="">
                      {offers.map((offer) => {
                        const app = apps.data?.find((item) => item.id === offer.id);
                        return (
                          <li
                            key={offer.id}
                            className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas-deep/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <span className="text-sm font-semibold text-ink">{offer.clientName}</span>
                              {app && (
                                <span className="text-xs text-ink-muted">
                                  {t("extend.level", { level: tLevels(`${app.level}.title`) })}
                                </span>
                              )}
                            </span>
                            <Button
                              onClick={() => letIn(offer)}
                              disabled={extend.isPending}
                              aria-busy={extend.isPending}
                              data-testid="ai-connect-extend"
                            >
                              {extend.isPending && (
                                <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
                              )}
                              {t("extend.action", { client: offer.clientName, name: spaceName ?? "" })}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                    {extend.isError && <FormAlert>{t("extend.failed")}</FormAlert>}
                  </>
                )}

                {screen === "pick" && (
                  <>
                    <p className="text-sm text-ink-soft sm:text-base">{t("pick.text")}</p>
                    <ClientTiles onPick={pick} />
                  </>
                )}

                {screen === "guide" && client && (
                  <ClientGuide clientKey={client} serverUrl={serverUrl} reason={reason} waiting />
                )}

                {screen === "none" && !loading && (
                  <div className="flex flex-col items-center gap-4 py-4 text-center">
                    <ClaudeLinkIllustration connected={false} partner="Grady" className="max-w-xs" />
                    <p className="max-w-md text-sm text-ink-soft">{t("none.text", { appName: APP_NAME })}</p>
                  </div>
                )}

                {screen === "done" && outcome && (
                  <DoneScene
                    kind={outcome.kind}
                    client={outcomeName ?? ""}
                    spaceName={spaceName}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <footer className="relative flex shrink-0 flex-col-reverse gap-2 border-t border-line/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-8 sm:py-4">
            {screen === "why" && (
              <>
                <Button variant="ghost" size="lg" onClick={later} className="text-ink-soft" data-testid="ai-connect-later">
                  {t("later")}
                </Button>
                <Button
                  size="lg"
                  autoFocus
                  onClick={() => setScreen("pick")}
                  data-testid="ai-connect-go"
                >
                  {t("why.connect")}
                </Button>
              </>
            )}
            {screen === "extend" && (
              <>
                <Button variant="ghost" size="lg" onClick={later} className="text-ink-soft" data-testid="ai-connect-later">
                  {t("later")}
                </Button>
                <Button variant="secondary" size="lg" onClick={() => setScreen("pick")}>
                  {t("extend.another")}
                </Button>
              </>
            )}
            {(screen === "pick" || screen === "guide") && (
              <>
                <p className="flex-1 text-xs text-ink-muted">{t("laterHint")}</p>
                <Button variant="ghost" size="lg" onClick={later} className="text-ink-soft" data-testid="ai-connect-later">
                  {t("later")}
                </Button>
              </>
            )}
            {screen === "none" && !loading && (
              <Button size="lg" autoFocus onClick={onClose} data-testid="ai-connect-finish">
                {t("none.done")}
              </Button>
            )}
            {screen === "done" && (
              <Button size="lg" autoFocus onClick={onClose} data-testid="ai-connect-finish">
                {t("done.finish")}
              </Button>
            )}
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function toLive(app: ConnectedApp): LiveGrant {
  return { id: app.id, clientName: app.clientName, spaceIds: app.spaceIds };
}

/** The tile a connection's name belongs to, for the analytics (never the name itself). */
function choiceOf(clientName: string): AiChoiceKey {
  return (clientOfName(AI_CLIENTS, clientName)?.key as AiClientKey | undefined) ?? "other";
}

/** Connected: the line closes with a tick, confetti in the brand's teal, three things to try. */
function DoneScene({
  kind,
  client,
  spaceName,
}: {
  kind: "connected" | "extended";
  client: string;
  spaceName: string | null;
}) {
  const t = useTranslations("mcp.connect");
  const reduceMotion = useReducedMotionSafe();
  const anchor = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (reduceMotion || !isAnimationsEnabled()) return;
    const timer = window.setTimeout(() => {
      const rect = anchor.current?.getBoundingClientRect();
      const color = getComputedStyle(document.documentElement).getPropertyValue("--color-teal").trim();
      void confetti({
        origin: rect
          ? { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight }
          : { x: 0.5, y: 0.4 },
        spread: 110,
        particleCount: 90,
        startVelocity: 45,
        gravity: 0.9,
        ticks: 220,
        zIndex: 70,
        colors: color ? [color] : undefined,
        disableForReducedMotion: true,
      });
    }, MOTION_S.base * 1000);
    return () => window.clearTimeout(timer);
  }, [reduceMotion]);

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div ref={anchor} className="flex w-full justify-center">
        <ClaudeLinkIllustration connected partner={client} />
      </div>
      <motion.p
        className="max-w-md text-base text-ink sm:text-lg"
        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduceMotion ? TRANSITION.none : { ...TRANSITION.enter, delay: 0.2 }}
      >
        {kind === "extended"
          ? t("done.extended", { client, name: spaceName ?? "" })
          : t("done.connected", { client, appName: APP_NAME })}
      </motion.p>
      <div className="flex w-full max-w-lg flex-col gap-2 text-left">
        <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">{t("done.tryTitle")}</p>
        <ul className="flex flex-col gap-2">
          {TRY_PROMPTS.map((prompt, index) => {
            const sentence = t(`try.${prompt}`);
            return (
              <motion.li
                key={prompt}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={
                  reduceMotion ? TRANSITION.none : { ...SPRING.snap, delay: 0.35 + index * 0.12, ease: EASE.enter }
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(sentence.replace(/^[„“"]|[“"]$/g, "")).then(() => {
                      setCopied(prompt);
                      window.setTimeout(() => setCopied((current) => (current === prompt ? null : current)), 2000);
                    });
                  }}
                  aria-label={`${t("done.copy")}: ${sentence}`}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-2xl rounded-bl-md border border-violet/30 bg-violet/10 px-3.5 py-2 text-left text-sm text-ink outline-none transition-colors hover:bg-violet/15 focus-visible:ring-3 focus-visible:ring-violet/40"
                >
                  <span className="flex-1">{sentence}</span>
                  {copied === prompt ? (
                    <CheckIcon aria-hidden className="size-4 shrink-0 text-teal" />
                  ) : (
                    <CopyIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
                  )}
                </button>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
