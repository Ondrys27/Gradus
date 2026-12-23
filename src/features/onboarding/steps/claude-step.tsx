import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  AddressCopy,
  ConnectGuide,
  ExamplePrompts,
  OpenClaudeButton,
} from "@/features/mcp/connect-steps";
import { ClaudeLinkIllustration } from "@/features/mcp/link-illustration";
import { canonicalResource } from "@/features/mcp/address";
import { useClaudeConnection } from "@/features/mcp/queries";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import { StepShell } from "../step-shell";

/**
 * "Connect Gradus with Claude" (36.9), the step right after the username:
 * what it does in three example prompts, the server address to paste and
 * the guide for Claude on the web, in the desktop app and on the phone.
 * "Open Claude" goes to its connectors page in a new tab; meanwhile the step
 * keeps asking whether a connection appeared, and when it does, the line in
 * the picture closes with a tick and the step is ticked off. "Not now" moves
 * on; the dashboard offers it once more on the next day (claude-connect-card).
 */
export function ClaudeStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const t = useTranslations("onboarding.claude");
  const tActions = useTranslations("onboarding.actions");
  const connection = useClaudeConnection({ poll: true });
  const connected = (connection.data?.active.length ?? 0) > 0;
  const [serverUrl, setServerUrl] = useState("");
  useEffect(() => {
    setServerUrl(canonicalResource(window.location.origin));
  }, []);

  // The connection that appears while the step is open counts once.
  const wasConnected = useRef<boolean | null>(null);
  useEffect(() => {
    if (connection.data === undefined) return;
    if (wasConnected.current === false && connected) {
      track("claude_connect_nudge", { where: "onboarding", action: "connected" });
    }
    wasConnected.current = connected;
  }, [connection.data, connected]);

  return (
    <StepShell
      gradyState={connected ? "happy" : "pointing"}
      title={t("title", { appName: APP_NAME })}
      description={connected ? t("connected") : t("description", { appName: APP_NAME })}
      onBack={onBack}
      footer={
        connected ? (
          <Button type="button" size="lg" autoFocus onClick={onNext} className="w-full sm:w-auto">
            {tActions("next")}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => {
                track("claude_connect_nudge", { where: "onboarding", action: "later" });
                onNext();
              }}
              className="w-full text-ink-soft sm:w-auto"
            >
              {t("later")}
            </Button>
            <OpenClaudeButton where="onboarding" size="lg" className="w-full sm:w-auto" />
          </>
        )
      }
    >
      <div className="flex justify-center pt-1" data-reveal="">
        <ClaudeLinkIllustration connected={connected} />
      </div>
      <ExamplePrompts />
      {!connected && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
              {t("addressTitle")}
            </p>
            <AddressCopy serverUrl={serverUrl} />
          </div>
          <ConnectGuide serverUrl={serverUrl} where="onboarding" />
          <p className="text-center text-xs text-ink-muted">{t("laterHint")}</p>
        </>
      )}
    </StepShell>
  );
}
