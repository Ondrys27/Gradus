"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  LaptopIcon,
  MessageSquareTextIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/features/finance/segmented";
import { SettingsSection } from "@/features/settings/ui";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  CLAUDE_CONNECTORS_URL,
  CONNECT_EXAMPLES,
  CONNECT_PLATFORMS,
  CONNECT_STEPS,
  defaultPlatform,
  type ConnectPlatform,
} from "./connect-nudge";

/** Where the guide is shown; the analytics tell them apart. */
export type ConnectWhere = "onboarding" | "dashboard" | "settings" | "company";

/**
 * "How to connect to Claude" (28.8, platforms 36.9): the steps for Claude on
 * the web, in the desktop app and on the phone as tabs, each step with a
 * small drawing of its screen (drawn from the app's tokens, not a screenshot
 * of Claude, so it never goes stale with their design). The tab opens on
 * the device at hand.
 */
export function ConnectGuide({
  serverUrl,
  where,
  className,
}: {
  serverUrl: string;
  where: ConnectWhere;
  className?: string;
}) {
  const t = useTranslations("mcp.guide");
  const [platform, setPlatform] = useState<ConnectPlatform>("web");
  useEffect(() => {
    setPlatform(defaultPlatform(navigator.userAgent));
  }, []);
  const steps = CONNECT_STEPS[platform];
  const panelId = (value: ConnectPlatform) => `connect-guide-${where}-${value}`;

  return (
    <div data-tutorial="apps-connect-steps" className={cn("flex flex-col gap-4", className)}>
      <Segmented
        label={t("platformLabel")}
        value={platform}
        options={CONNECT_PLATFORMS.map((value) => ({ value, label: t(`platforms.${value}.label`) }))}
        onChange={setPlatform}
        panelId={panelId}
      />
      <ol
        key={platform}
        id={panelId(platform)}
        role="tabpanel"
        aria-labelledby={`tab-${platform}`}
        data-stagger=""
        className={cn("grid gap-3", steps.length > 3 && "sm:grid-cols-2")}
      >
        {steps.map((step, index) => (
          <li key={step} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
            <div aria-hidden>
              <StepPicture step={step} serverUrl={serverUrl} />
            </div>
            <p className="text-sm text-ink">
              <span className="mr-1.5 font-semibold text-violet">{index + 1}.</span>
              {t(`platforms.${platform}.steps.${step}`, { appName: APP_NAME })}
            </p>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-muted">{t("teams")}</p>
    </div>
  );
}

/** The server address with Copy, the one thing to paste into Claude. */
export function AddressCopy({
  serverUrl,
  className,
}: {
  serverUrl: string;
  className?: string;
}) {
  const t = useTranslations("mcp.settings");
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row", className)}>
      <Input
        readOnly
        data-tutorial="apps-server-address"
        value={serverUrl}
        aria-label={t("addressTitle")}
        className="font-mono text-sm"
        onFocus={(event) => event.target.select()}
      />
      <Button
        variant="secondary"
        data-tutorial="apps-copy-address"
        disabled={!serverUrl}
        onClick={() => {
          void navigator.clipboard?.writeText(serverUrl).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? (
          <CheckIcon aria-hidden data-icon="inline-start" />
        ) : (
          <CopyIcon aria-hidden data-icon="inline-start" />
        )}
        {copied ? t("copied") : t("copy")}
      </Button>
    </div>
  );
}

/** "Open Claude": its connectors page in a new tab, counted for where it was pressed. */
export function OpenClaudeButton({
  where,
  variant = "default",
  size,
  className,
  autoFocus,
}: {
  where: ConnectWhere;
  variant?: "default" | "secondary" | "ghost";
  size?: "sm" | "lg";
  className?: string;
  autoFocus?: boolean;
}) {
  const t = useTranslations("mcp.guide");
  return (
    <a
      href={CLAUDE_CONNECTORS_URL}
      target="_blank"
      rel="noopener"
      autoFocus={autoFocus}
      className={buttonVariants({ variant, size, className })}
      onClick={() => track("claude_connect_nudge", { where, action: "opened" })}
    >
      {t("open")}
      <ExternalLinkIcon aria-hidden data-icon="inline-end" />
    </a>
  );
}

/** "Tell Claude:" and three things people ask it, as its chat bubbles. */
export function ExamplePrompts({ className }: { className?: string }) {
  const t = useTranslations("mcp.guide");
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">{t("examplesTitle")}</p>
      <ul data-stagger="" className="flex flex-col gap-2">
        {CONNECT_EXAMPLES.map((example) => (
          <li
            key={example}
            className="flex items-start gap-2.5 self-start rounded-2xl rounded-bl-md border border-violet/30 bg-violet/10 px-3.5 py-2 text-sm text-ink"
          >
            <MessageSquareTextIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-violet" />
            <span>{t(`examples.${example}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Settings → Connected apps keeps the guide as a section of its own. */
export function ConnectSteps({ serverUrl }: { serverUrl: string }) {
  const t = useTranslations("mcp.guide");
  return (
    <SettingsSection id="settings-mcp-steps" title={t("title")} description={t("hint")}>
      <ConnectGuide serverUrl={serverUrl} where="settings" className="py-4 first:pt-0" />
    </SettingsSection>
  );
}

// --- the small drawings -------------------------------------------------------

function StepPicture({ step, serverUrl }: { step: string; serverUrl: string }) {
  const t = useTranslations("mcp.guide.pictures");
  switch (step) {
    case "settings":
      return (
        <Frame>
          <Row muted>{t("profile")}</Row>
          <Row highlight>
            <SettingsIcon aria-hidden className="size-3" />
            {t("settings")}
          </Row>
          <Row highlight>{t("connectors")}</Row>
        </Frame>
      );
    case "add":
      return (
        <Frame>
          <Row muted>{t("connectors")}</Row>
          <Row highlight>
            <PlusIcon aria-hidden className="size-3" />
            {t("addCustom")}
          </Row>
        </Frame>
      );
    case "paste":
      return (
        <Frame>
          <Field label={t("name")} value={APP_NAME} />
          <Field label={t("url")} value={serverUrl} mono />
          <Row highlight>{t("addButton")}</Row>
        </Frame>
      );
    case "connect":
      return (
        <Frame>
          <Row muted>{APP_NAME}</Row>
          <Row highlight>{t("connect")}</Row>
          <Row muted>{t("consent", { appName: APP_NAME })}</Row>
        </Frame>
      );
    case "enable":
      return (
        <Frame>
          <Row highlight>
            <PlusIcon aria-hidden className="size-3" />
            {t("connectors")}
          </Row>
          <Row>
            <span className="flex-1">{APP_NAME}</span>
            <Toggle on />
          </Row>
        </Frame>
      );
    case "elsewhere":
      return (
        <Frame>
          <Row highlight>
            <LaptopIcon aria-hidden className="size-3" />
            {t("onComputer")}
          </Row>
          <Row muted>{t("connectors")}</Row>
        </Frame>
      );
    case "appears":
      return (
        <Frame>
          <Row muted>{t("connectors")}</Row>
          <Row highlight>
            <CheckIcon aria-hidden className="size-3 text-teal" />
            {APP_NAME}
          </Row>
        </Frame>
      );
    default:
      return null;
  }
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-canvas-deep p-2.5">
      <div className="mb-1 flex gap-1">
        <span className="size-1.5 rounded-full bg-line-strong" />
        <span className="size-1.5 rounded-full bg-line-strong" />
        <span className="size-1.5 rounded-full bg-line-strong" />
      </div>
      {children}
    </div>
  );
}

function Row({
  children,
  highlight,
  muted,
}: {
  children: ReactNode;
  highlight?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={
        highlight
          ? "flex items-center gap-1.5 rounded-lg border border-violet/60 bg-violet/15 px-2 py-1 text-[11px] text-ink"
          : muted
            ? "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-ink-muted"
            : "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] text-ink-soft"
      }
    >
      {children}
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 px-1">
      <span className="text-[10px] text-ink-muted">{label}</span>
      <span
        className={`truncate rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink ${mono ? "font-mono" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "relative inline-block h-3 w-5 rounded-full",
        on ? "bg-teal" : "bg-line-strong",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 size-2 rounded-full bg-canvas",
          on ? "left-2.5" : "left-0.5",
        )}
      />
    </span>
  );
}
