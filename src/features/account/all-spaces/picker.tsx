"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Building2Icon, ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/ui/page-header";
import { isActivePath, navItems, workerOnlyItems } from "@/components/layout/nav-items";
import { SpaceLogo, useSpaceLabel } from "@/components/layout/space-switcher";
import { cn } from "@/lib/utils";
import { useSession } from "../queries";
import { openInSpace, useAllSpaces, useSpaceFilter } from "./queries";
import { toneFill } from "@/components/ui/tone";

/** The dashboard, Tasks and Calendar: their "All companies" view while it is on (36.6). */
export function AllSpacesGate({ all, children }: { all: ReactNode; children: ReactNode }) {
  return useAllSpaces() ? all : children;
}

/**
 * A section of one company (contacts, deals, finance, Company…) while "All
 * companies" is on: nothing of any company is mixed in, the person picks the
 * company to open the section in, and the switch ends the view.
 */
export function AllSpacesPicker() {
  const t = useTranslations("spaces.all.picker");
  const tNav = useTranslations("nav");
  const pathname = usePathname();
  const { spaces } = useSession();
  const { tones } = useSpaceFilter();
  const label = useSpaceLabel();
  const section = [...navItems, ...workerOnlyItems].find((item) => isActivePath(pathname, item.href));
  const name = section ? tNav(section.key) : "";

  function open(spaceId: string) {
    openInSpace(spaceId, `${window.location.pathname}${window.location.search}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6" data-testid="all-spaces-picker">
      <PageHeader title={t("title", { section: name })} description={t("text")} />
      <ul data-stagger="" className="flex flex-col gap-2">
        {spaces.map((space) => (
          <li key={space.spaceId}>
            <button
              type="button"
              onClick={() => open(space.spaceId)}
              data-testid="all-spaces-pick"
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface/70 px-3 py-2.5 text-left outline-none transition-colors duration-(--motion-fast) hover:border-line-strong hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span aria-hidden className={cn("h-8 w-1 shrink-0 rounded-full", toneFill[tones.get(space.spaceId) ?? "neutral"])} />
              <SpaceLogo space={space} className="size-9" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold text-ink">{label(space)}</span>
                <span className="truncate text-xs text-ink-muted">
                  {space.role === "owner" ? t("own") : (space.jobTitle ?? t("worker"))}
                </span>
              </span>
              <span className="hidden text-sm text-violet sm:inline">{t("open", { section: name })}</span>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
            </button>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <Building2Icon aria-hidden className="size-4 shrink-0" />
        {t("hint")}
      </p>
    </div>
  );
}
