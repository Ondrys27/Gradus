"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { SPRING, TRANSITION } from "@/lib/motion";
import {
  EllipsisIcon,
  FlagIcon,
  LifeBuoyIcon,
  LockIcon,
  LogOutIcon,
  SettingsIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SpaceList } from "./space-switcher";
import { useSignOut, useUserSettings } from "@/features/account/queries";
import { localizedPath } from "@/lib/routes";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { useReportProblem } from "@/features/feedback/report-provider";
import { cn } from "@/lib/utils";
import { isActivePath } from "./nav-items";
import { NavLink } from "./nav-link";
import { usePendingHref } from "./nav-pending";
import { useNavItems, type NavItemState } from "./use-nav";
import { LockedSectionPopover } from "./lock-hint";
import { NavBadge } from "./nav-badge";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { EditMenuContext } from "./edit-menu-context";
import { navGroupHeading } from "./nav-group-heading";

const accountItems = [
  { key: "profile", href: "/app/nastaveni/ucet", icon: UserRoundIcon },
  { key: "settings", href: "/app/nastaveni", icon: SettingsIcon },
] as const;

/**
 * Floating glass bar for phones. It stops short of the right edge:
 * the bottom-right corner belongs to Grady. Its slots follow the sidebar
 * (30.9, 32.2): the first four sections of the menu, "More" holds the rest
 * in the same groups as the sidebar. A long press on the bar offers "Edit menu".
 */
export function BottomNav() {
  const t = useTranslations("nav");
  // The tapped item lights up at once, before its page arrives.
  const currentPath = usePathname();
  const pendingHref = usePendingHref();
  const pathname = pendingHref ?? currentPath;
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  useCloseOnErrorScreen(closeMore);
  const signOut = useSignOut();
  const settings = useUserSettings();
  const report = useReportProblem();
  const { primary: primaryItems, more: moreItems, moreGroups } = useNavItems();
  const moreActive = [...moreItems, ...accountItems].some((item) =>
    isActivePath(pathname, item.href),
  );

  return (
    <>
      <EditMenuContext>
      <nav
        aria-label={t("label")}
        data-vt-name="app-bottom-nav"
        className="fixed right-[calc(max(16px,env(safe-area-inset-right))+64px+8px)] bottom-[calc(12px+env(safe-area-inset-bottom))] left-[max(16px,env(safe-area-inset-left))] z-nav flex h-16 items-stretch justify-around rounded-2xl border border-line/70 bg-surface/60 px-0.5 shadow-popover backdrop-blur-xl select-none md:hidden"
      >
        {primaryItems.map((item) =>
          item.locked ? (
            <LockedBottomNavItem key={item.key} item={item} />
          ) : (
            <BottomNavLink
              key={item.key}
              href={item.href}
              tour={`nav-${item.key}`}
              icon={item.icon}
              label={t(item.key)}
              active={isActivePath(pathname, item.href)}
              fresh={item.fresh || item.granted}
              badge={item.badge}
            />
          ),
        )}
        <BottomNavButton
          icon={EllipsisIcon}
          label={t("more")}
          active={moreActive}
          badge={moreItems.reduce((sum, item) => sum + item.badge, 0)}
          dot={moreItems.some((item) => item.granted)}
          onClick={() => setMoreOpen(true)}
        />
      </nav>
      </EditMenuContext>

      <BottomSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        title={t("more")}
        closeLabel={t("close")}
        className="md:hidden"
      >
        <SpaceList />
        {moreGroups.map((group) => {
          const heading = navGroupHeading(group, t);
          return (
          <section
            key={group.key}
            aria-label={heading ?? undefined}
            data-nav-group={group.key}
            className="mt-4 flex flex-col gap-2 first:mt-0"
          >
            {heading && <h3 className="micro-label px-1 text-ink-muted/80">{heading}</h3>}
            <ul className="grid grid-cols-2 gap-3">
              {group.items.map((item) => {
                const active = isActivePath(pathname, item.href);
                if (item.locked) {
                  return (
                    <li key={item.key}>
                      <LockedSectionPopover
                        item={item}
                        side="top"
                        onNavigate={() => setMoreOpen(false)}
                        trigger={
                          <button
                            type="button"
                            aria-label={t("lockedLabel", { section: t(item.key) })}
                            className="flex min-h-20 w-full cursor-pointer flex-col justify-between gap-3 rounded-card border border-line bg-canvas-deep/40 p-4 text-left text-sm font-semibold text-ink-muted/60 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            <LockIcon aria-hidden className="size-5" />
                            {t(item.key)}
                          </button>
                        }
                      />
                    </li>
                  );
                }
                return (
                  <li key={item.key}>
                    <NavLink
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex min-h-20 flex-col justify-between gap-3 rounded-card border p-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        active
                          ? "border-violet/60 bg-violet/20 text-ink shadow-glow-strong"
                          : item.fresh
                            ? "border-teal/50 bg-teal/10 text-ink shadow-[0_0_18px_-4px_var(--color-teal)]"
                            : "border-line bg-canvas-deep/60 text-ink-soft",
                      )}
                    >
                      <span className="relative inline-block">
                        <item.icon aria-hidden className={cn("size-5", active && "text-violet")} />
                        <NavBadge count={item.badge} />
                        {(item.fresh || item.granted) && (
                          <span
                            aria-hidden
                            className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-teal shadow-[0_0_8px_var(--color-teal)] motion-safe:animate-pulse"
                          />
                        )}
                      </span>
                      {t(item.key)}
                      {item.fresh && <span className="sr-only">{t("justUnlocked")}</span>}
                      {!item.fresh && item.granted && (
                        <span className="sr-only">{t("newlyAvailable")}</span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </section>
          );
        })}

        <ul className="mt-4 flex flex-col gap-1 border-t border-line pt-3">
          {accountItems.map(({ key, href, icon: Icon }) => {
            const active = isActivePath(pathname, href);
            return (
              <li key={key}>
                <NavLink
                  href={href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "bg-violet/15 text-ink" : "text-ink-soft",
                  )}
                >
                  <Icon aria-hidden className={cn("size-5", active && "text-violet")} />
                  {t(key)}
                </NavLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                report.open("more_panel");
              }}
              className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-ink-soft outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <FlagIcon aria-hidden className="size-5" />
              {t("report")}
            </button>
          </li>
          <li>
            <a
              href={localizedPath("support", settings.locale)}
              target="_blank"
              rel="noopener"
              onClick={() => setMoreOpen(false)}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-ink-soft outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <LifeBuoyIcon aria-hidden className="size-5" />
              {t("support")}
            </a>
          </li>
          <li>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-pink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <LogOutIcon aria-hidden className="size-5" />
              {t("signOut")}
            </button>
          </li>
        </ul>
      </BottomSheet>
    </>
  );
}

type ItemProps = {
  icon: LucideIcon;
  label: string;
  active: boolean;
  fresh?: boolean;
  /** A quiet dot only (More: something new waits inside). */
  dot?: boolean;
  badge?: number;
};

function ItemBody({ icon: Icon, label, active, fresh, dot, badge = 0 }: ItemProps) {
  const reduceMotion = useReducedMotionSafe();
  return (
    <>
      {active && (
        <motion.span
          layoutId="bottom-nav-active"
          transition={reduceMotion ? TRANSITION.none : SPRING.drag}
          className="absolute inset-x-0.5 inset-y-1.5 rounded-xl border border-violet/60 bg-violet/20 shadow-glow-strong"
        />
      )}
      {!active && fresh && (
        <span
          aria-hidden
          className="absolute inset-x-0.5 inset-y-1.5 rounded-xl border border-teal/50 bg-teal/10 shadow-[0_0_18px_-4px_var(--color-teal)]"
        />
      )}
      <span className="relative inline-block">
        <Icon aria-hidden className={cn("size-5", active ? "text-violet" : undefined)} />
        <NavBadge count={badge} />
        {(fresh || dot) && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-teal shadow-[0_0_8px_var(--color-teal)] motion-safe:animate-pulse"
          />
        )}
      </span>
      <span className="relative max-w-full truncate text-[9px] leading-none font-medium tracking-tighter min-[440px]:text-[10px] min-[440px]:tracking-tight">
        {label}
      </span>
    </>
  );
}

/** Dimmed, tappable to see what the section does and what unlocks it. */
function LockedBottomNavItem({ item }: { item: NavItemState }) {
  const t = useTranslations("nav");
  return (
    <LockedSectionPopover
      item={item}
      side="top"
      trigger={
        <button
          type="button"
          aria-label={t("lockedLabel", { section: t(item.key) })}
          data-tour={`nav-${item.key}`}
          className="relative flex min-w-11 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-ink-muted/60 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <LockIcon aria-hidden className="size-5" />
          <span className="max-w-full truncate text-[9px] leading-none font-medium tracking-tighter min-[440px]:text-[10px] min-[440px]:tracking-tight">
            {t(item.key)}
          </span>
        </button>
      }
    />
  );
}

const itemClass = (active: boolean) =>
  cn(
    "relative flex min-w-11 flex-1 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl outline-none transition-transform duration-(--motion-fast) select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90 motion-reduce:transition-none motion-reduce:active:scale-100",
    active ? "text-ink" : "text-ink-muted",
  );

function BottomNavLink({ href, tour, ...props }: ItemProps & { href: string; tour?: string }) {
  return (
    <NavLink
      href={href}
      data-tour={tour}
      aria-current={props.active ? "page" : undefined}
      className={itemClass(props.active)}
    >
      <ItemBody {...props} />
    </NavLink>
  );
}

function BottomNavButton({ onClick, ...props }: ItemProps & { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={itemClass(props.active)}
    >
      <ItemBody {...props} />
    </button>
  );
}
