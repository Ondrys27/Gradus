"use client";

import type { ReactNode } from "react";
import {
  BookOpenIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  EllipsisVerticalIcon,
  HouseIcon,
  MenuIcon,
  MonitorDownIcon,
  ShareIcon,
  StarIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Logo } from "@/components/layout/logo";
import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StepPicture as Picture, ToolIcon, UiLabel } from "./guides";

const TOOL_ICONS: Record<ToolIcon, LucideIcon> = {
  back: ChevronLeftIcon,
  forward: ChevronRightIcon,
  share: ShareIcon,
  book: BookOpenIcon,
  tabs: CopyIcon,
  more: EllipsisVerticalIcon,
  menu: MenuIcon,
  install: MonitorDownIcon,
  star: StarIcon,
  home: HouseIcon,
};

/** The marked control: a teal ring with a soft pulse (none with reduced motion). */
function Mark({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("relative inline-flex items-center rounded-lg bg-teal/15 text-teal ring-2 ring-teal", className)}>
      {children}
      <span
        aria-hidden
        className="absolute -top-1 -right-1 size-2.5 rounded-full bg-teal motion-safe:animate-ping"
      />
    </span>
  );
}

/** A phone screen or a computer window, the stage of every picture. */
function Frame({ device, children }: { device: "phone" | "desktop"; children: ReactNode }) {
  if (device === "desktop") {
    return (
      <div className="relative mx-auto flex h-36 w-full max-w-80 flex-col overflow-hidden rounded-xl border border-line-strong bg-canvas-deep">
        {children}
      </div>
    );
  }
  return (
    <div className="relative mx-auto flex h-36 w-full max-w-56 flex-col overflow-hidden rounded-t-[28px] border-x-4 border-t-4 border-line-strong bg-canvas-deep">
      {children}
    </div>
  );
}

/** A grey stand-in for a page's content. */
function PageLines() {
  return (
    <div aria-hidden className="flex min-h-0 flex-1 shrink flex-col gap-1.5 overflow-hidden p-3">
      <span className="h-2 w-2/3 rounded-full bg-line" />
      <span className="h-2 w-1/2 rounded-full bg-line/70" />
      <span className="h-2 w-3/5 rounded-full bg-line/50" />
    </div>
  );
}

function Toolbar({ picture, device }: { picture: Extract<Picture, { kind: "toolbar" }>; device: "phone" | "desktop" }) {
  const icons = picture.icons.map((key) => {
    const Icon = TOOL_ICONS[key];
    const glyph = <Icon aria-hidden className="size-4" />;
    return key === picture.mark ? (
      <Mark key={key} className="p-1">
        {glyph}
      </Mark>
    ) : (
      <span key={key} className="inline-flex p-1 text-ink-muted">
        {glyph}
      </span>
    );
  });
  if (device === "desktop") {
    return (
      <>
        <div className="flex items-center gap-1.5 border-b border-line px-3 py-2">
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="size-2 rounded-full bg-line-strong" />
          <span className="ml-2 flex h-7 flex-1 items-center justify-end gap-1 rounded-full bg-surface px-2">
            {icons}
          </span>
        </div>
        <PageLines />
      </>
    );
  }
  const bar = (
    <div className="flex items-center gap-1 border-line bg-surface px-2 py-1.5">
      {picture.at === "top" && <span className="h-6 flex-1 rounded-full bg-canvas" />}
      <span className={cn("flex items-center", picture.at === "top" ? "gap-1" : "w-full justify-between")}>
        {icons}
      </span>
    </div>
  );
  return picture.at === "top" ? (
    <>
      {bar}
      <PageLines />
    </>
  ) : (
    <>
      <PageLines />
      <div className="mx-2 mb-2 h-6 rounded-full bg-surface" />
      {bar}
    </>
  );
}

function Menu({
  picture,
  label,
}: {
  picture: Extract<Picture, { kind: "menu" }>;
  label: (key: UiLabel) => string;
}) {
  const rows = picture.items.map((item) =>
    item === picture.mark ? (
      <Mark key={item} className="w-full px-2 py-1">
        <span className="truncate text-[11px] font-medium">{label(item)}</span>
      </Mark>
    ) : (
      <span key={item} className="truncate px-2 py-1 text-[11px] text-ink-soft">
        {label(item)}
      </span>
    ),
  );
  if (picture.at === "dropdown") {
    return (
      <>
        <PageLines />
        <div className="absolute top-2 right-2 flex w-36 flex-col gap-0.5 rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover">
          {rows}
        </div>
      </>
    );
  }
  return (
    <>
      <PageLines />
      <div className="flex shrink-0 flex-col gap-0.5 rounded-t-2xl border-t border-line-strong bg-surface p-2">{rows}</div>
    </>
  );
}

function Confirm({
  picture,
  label,
  cancel,
}: {
  picture: Extract<Picture, { kind: "confirm" }>;
  label: (key: UiLabel) => string;
  cancel: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-3">
      <div className="flex w-full max-w-52 flex-col gap-2 rounded-xl border border-line-strong bg-surface p-2.5 shadow-popover">
        <span className="truncate text-center text-[11px] font-semibold text-ink">{label(picture.title)}</span>
        <span className="flex items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-logo-night">
            <Logo className="h-3" />
          </span>
          <span className="truncate text-[11px] text-ink-soft">{APP_NAME}</span>
        </span>
        {picture.toggle && (
          <span className="flex items-center justify-between gap-2 text-[10px] text-ink-muted">
            <span className="truncate">{label(picture.toggle)}</span>
            <span className="h-3.5 w-6 shrink-0 rounded-full bg-green" />
          </span>
        )}
        <span className="flex items-center justify-end gap-2">
          <span className="px-1.5 text-[11px] text-ink-muted">{cancel}</span>
          <Mark className="px-2 py-0.5">
            <span className="text-[11px] font-semibold">{label(picture.action)}</span>
          </Mark>
        </span>
      </div>
    </div>
  );
}

function MenuBar({
  picture,
  label,
}: {
  picture: Extract<Picture, { kind: "menubar" }>;
  label: (key: UiLabel) => string;
}) {
  return (
    <>
      <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-1.5 text-[11px] text-ink-soft">
        <span className="size-2.5 rounded-full bg-ink-muted" />
        {picture.menus.map((menu) => (
          <span
            key={menu}
            className={cn("rounded px-1", menu === picture.open && "bg-violet/25 text-ink")}
          >
            {label(menu)}
          </span>
        ))}
      </div>
      <PageLines />
      <div className="absolute top-8 left-8 flex w-40 flex-col gap-0.5 rounded-lg border border-line-strong bg-surface p-1.5 shadow-popover">
        {picture.items.map((item) =>
          item === picture.mark ? (
            <Mark key={item} className="w-full px-2 py-0.5">
              <span className="truncate text-[11px] font-medium">{label(item)}</span>
            </Mark>
          ) : (
            <span key={item} className="truncate px-2 py-0.5 text-[11px] text-ink-soft">
              {label(item)}
            </span>
          ),
        )}
      </div>
    </>
  );
}

function Done({ device }: { device: "phone" | "desktop" }) {
  const app = (
    <span className="flex flex-col items-center gap-1">
      <Mark className="rounded-xl p-0 ring-offset-2 ring-offset-canvas-deep">
        <span className="grid size-10 place-items-center rounded-xl bg-logo-night">
          <Logo className="h-4" />
        </span>
      </Mark>
      <span className="text-[10px] text-ink">{APP_NAME}</span>
    </span>
  );
  const other = (key: number) => <span key={key} className="size-10 rounded-xl bg-surface" />;
  if (device === "desktop") {
    return (
      <>
        <PageLines />
        <div className="mx-auto mb-2 flex items-end gap-2 rounded-2xl border border-line bg-surface/70 px-3 py-1.5">
          {[0, 1].map(other)}
          {app}
          {[2].map(other)}
        </div>
      </>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-4 content-start gap-3 p-4">
      {[0, 1, 2].map(other)}
      {app}
      {[3, 4].map(other)}
    </div>
  );
}

/** A step drawn: what the user looks for on their own screen, the control to press marked. */
export function StepPicture({ picture, device }: { picture: Picture; device: "phone" | "desktop" }) {
  const t = useTranslations("pwa.ui");
  const label = (key: UiLabel) => t(key, { appName: APP_NAME });
  return (
    <div aria-hidden className="pointer-events-none select-none">
      <Frame device={device}>
        {picture.kind === "toolbar" && <Toolbar picture={picture} device={device} />}
        {picture.kind === "menu" && <Menu picture={picture} label={label} />}
        {picture.kind === "confirm" && <Confirm picture={picture} label={label} cancel={t("cancel")} />}
        {picture.kind === "menubar" && <MenuBar picture={picture} label={label} />}
        {picture.kind === "done" && <Done device={device} />}
      </Frame>
    </div>
  );
}
