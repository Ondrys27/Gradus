"use client";

import { EllipsisIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { NavItem, NavKey } from "@/components/layout/nav-items";
import { navGroupHeading } from "@/components/layout/nav-group-heading";
import { bottomBarKeys, groupNavItems, NAV_ALWAYS, type NavPrefs } from "@/components/layout/nav-prefs";
import { cn } from "@/lib/utils";

/**
 * The menu as it will look (32.2), drawn beside the editor from the same
 * rules the sidebar and the phone bar use: the groups with their headings
 * (the person's own names and dividers included), hidden sections left out,
 * and the phone bar with its first four sections and "More". The dashboard
 * is shown as the open page.
 */
export function MenuPreview({
  items,
  prefs,
  barDefaults,
  className,
}: {
  items: readonly NavItem[];
  prefs: NavPrefs;
  barDefaults: readonly NavKey[];
  className?: string;
}) {
  const t = useTranslations("settings.menu");
  const tNav = useTranslations("nav");
  const groups = groupNavItems(items, prefs);
  const bar = bottomBarKeys(
    barDefaults,
    prefs,
    items.map((item) => item.key),
  );
  const byKey = new Map(items.map((item) => [item.key, item]));

  return (
    <div className={cn("flex flex-col gap-3", className)} data-testid="menu-preview" aria-hidden>
      <div className="hidden flex-col gap-2 md:flex">
        <span className="micro-label text-ink-muted/80">{t("preview.sidebar")}</span>
        <div
          data-testid="menu-preview-sidebar"
          className="flex flex-col rounded-2xl border border-line/70 bg-sidebar/70 px-2 py-2"
        >
          {groups.map((group, index) => {
            const heading = navGroupHeading(group, tNav);
            return (
              <div
                key={group.key}
                className={cn("flex flex-col gap-px", index > 0 && "mt-1.5 border-t border-line/60 pt-1.5")}
              >
                {heading && (
                  <span className="micro-label flex h-5 items-center truncate px-2 text-[9px] text-ink-muted/70">
                    {heading}
                  </span>
                )}
                {group.items.map((item) => {
                  const active = item.key === NAV_ALWAYS;
                  return (
                    <span
                      key={item.key}
                      data-preview-item={item.key}
                      className={cn(
                        "flex h-7 items-center gap-2 rounded-lg px-2 text-[11px] font-medium",
                        active
                          ? "border border-violet/50 bg-violet/15 text-ink"
                          : "text-ink-soft",
                      )}
                    >
                      <item.icon aria-hidden className={cn("size-3.5 shrink-0", active && "text-violet")} />
                      <span className="truncate">{tNav(item.key)}</span>
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="micro-label text-ink-muted/80">{t("preview.phoneBar")}</span>
        <div
          data-testid="menu-preview-bar"
          className="flex h-14 items-stretch justify-around rounded-2xl border border-line/70 bg-surface/70 px-1"
        >
          {bar.map((key) => {
            const item = byKey.get(key);
            if (!item) return null;
            const active = key === NAV_ALWAYS;
            return (
              <span
                key={key}
                data-preview-bar-item={key}
                className={cn(
                  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[9px] font-medium",
                  active ? "text-ink" : "text-ink-muted",
                )}
              >
                {active && (
                  <span className="absolute inset-x-0.5 inset-y-1 rounded-lg border border-violet/50 bg-violet/15" />
                )}
                <item.icon aria-hidden className={cn("relative size-4", active && "text-violet")} />
                <span className="relative max-w-full truncate px-0.5">{tNav(item.key)}</span>
              </span>
            );
          })}
          <span className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[9px] font-medium text-ink-muted">
            <EllipsisIcon aria-hidden className="size-4" />
            <span className="truncate">{tNav("more")}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
