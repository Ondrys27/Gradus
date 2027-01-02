"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  CheckIcon,
  DownloadIcon,
  LaptopIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StepPicture } from "./clients/types";

/**
 * The small drawing next to a step of the guide (38.2): a tiny screen of the
 * other product drawn from the app's own tokens, never a screenshot, so it
 * never goes stale with their design. One drawing per kind; the words in it
 * are the ones every service uses (Settings, Connectors, Add, Connect).
 */
export function StepPictureView({ picture, serverUrl }: { picture: StepPicture; serverUrl: string }) {
  const t = useTranslations("mcp.pictures");
  switch (picture) {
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
    case "toggle":
      return (
        <Frame>
          <Row muted>{t("settings")}</Row>
          <Row highlight>
            <span className="flex-1">{t("toggle")}</span>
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
    case "json":
      return (
        <Frame>
          <Row muted>{t("file")}</Row>
          <pre className="overflow-hidden rounded-lg bg-surface px-2 py-1 font-mono text-[10px] leading-4 text-ink-soft">
            {`"${APP_NAME.toLowerCase()}": {\n  "url": "${shorten(serverUrl)}"\n}`}
          </pre>
        </Frame>
      );
    case "install":
      return (
        <Frame>
          <Row muted>{APP_NAME}</Row>
          <Row highlight>
            <DownloadIcon aria-hidden className="size-3" />
            {t("install")}
          </Row>
        </Frame>
      );
    default:
      return null;
  }
}

function shorten(url: string): string {
  return url.length > 34 ? `${url.slice(0, 16)}…${url.slice(-16)}` : url;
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
      className={cn(
        "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]",
        highlight
          ? "border border-violet/60 bg-violet/15 text-ink"
          : muted
            ? "text-ink-muted"
            : "text-ink-soft",
      )}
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
        className={cn(
          "truncate rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink",
          mono && "font-mono",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={cn("relative inline-block h-3 w-5 rounded-full", on ? "bg-teal" : "bg-line-strong")}>
      <span className={cn("absolute top-0.5 size-2 rounded-full bg-canvas", on ? "left-2.5" : "left-0.5")} />
    </span>
  );
}
