"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import {
  Building2Icon,
  CheckIcon,
  ChevronsUpDownIcon,
  LayersIcon,
  LoaderCircleIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { useProfile, useSession } from "@/features/account/queries";
import { requestSpaceCreate } from "@/features/account/space-create-dialog";
import { requestSpaceName } from "@/features/account/space-name-dialog";
import { useSwitchSpace } from "@/features/account/space-switch";
import { ALL_SPACES_VIEW } from "@/features/account/space-cookie";
import {
  NAME_OFFER_KEY,
  groupSpaces,
  isSpaceSwitcherShortcut,
  needsName,
  spaceName,
  spaceTone,
  type SpaceMembership,
} from "@/features/account/spaces";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { useIsMac } from "@/lib/use-is-mac";
import { useIsPhone } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/** The spaces of the account and the active one. */
export function useSpaces() {
  const { spaces, spaceId, user, allSpaces } = useSession();
  const active = spaces.find((space) => space.spaceId === spaceId) ?? null;
  const owned = spaceId === user.id || active?.role === "owner";
  /** The account has its own space, so it may add a company (38.1; not an account only for the administration). */
  const canAdd = spaces.some((space) => space.spaceId === user.id);
  return {
    spaces,
    active,
    /** "All companies" (36.6) is on: no single company is shown. */
    all: Boolean(allSpaces),
    /** The account works in somebody else's company right now. */
    foreign: !allSpaces && !owned,
    /** There is somewhere else to go. */
    canSwitch: spaces.length > 1,
    canAdd,
    /** The switcher shows: somewhere to go, or "Add a company" (38.1). */
    shown: spaces.length > 1 || canAdd,
  };
}

/**
 * The label of a space: the company's name. The own company's comes from the
 * profile (live, so naming it shows at once), else from its invoices; "My
 * company" only until it has one.
 */
export function useSpaceLabel() {
  const t = useTranslations("spaces");
  const profile = useProfile();
  const { user } = useSession();
  return useCallback(
    (space: SpaceMembership | null) => {
      if (!space || (space.role === "owner" && space.spaceId === user.id)) {
        return profile.company_name?.trim() || space?.companyName || t("mine");
      }
      // An added company (38.1) has its own name; somebody else's company theirs.
      if (space.role === "owner") return space.companyName ?? t("mine");
      return spaceName(space) ?? t("unnamed");
    },
    [t, profile.company_name, user.id],
  );
}

export function SpaceLogo({ space, className }: { space: SpaceMembership | null; className?: string }) {
  const label = useSpaceLabel();
  return (
    <Avatar
      src={space?.logoUrl}
      name={label(space)}
      className={cn("size-7 rounded-lg border-teal/50 bg-teal/15 text-xs text-teal", className)}
    />
  );
}

/** The company's colour as a short upright stripe: the same tone as SpaceStripe along the bar. */
function ToneStripe({ space, className }: { space: SpaceMembership | null; className?: string }) {
  return (
    <span
      aria-hidden
      data-tone={spaceTone(space)}
      className={cn(
        "w-1 shrink-0 rounded-full",
        spaceTone(space) === "teal" ? "bg-teal shadow-[0_0_8px_var(--color-teal)]" : "bg-violet",
        className,
      )}
    />
  );
}

/** "All companies" (36.6): the colours of several companies in one stripe. */
function AllStripe({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-tone="all"
      className={cn("w-1 shrink-0 rounded-full bg-linear-to-b from-violet via-teal to-gold", className)}
    />
  );
}

const itemClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-[15px] text-ink-soft outline-none select-none mouse:min-h-10 data-highlighted:bg-surface-hover data-highlighted:text-ink data-disabled:cursor-wait data-disabled:opacity-60";

/**
 * Switching from a menu row. Into the own company without a name the app
 * offers to name it after the reload (SpaceNameHost).
 */
function useSpacePick() {
  const profile = useProfile();
  const { user } = useSession();
  const { state, switchTo } = useSwitchSpace();
  const pick = useCallback(
    (space: SpaceMembership) => {
      if (needsName(space, profile.company_name, user.id)) {
        try {
          window.sessionStorage.setItem(NAME_OFFER_KEY, space.spaceId);
        } catch {
          // Private mode without storage: the name can still be given in the menu.
        }
      }
      void switchTo(space.spaceId);
    },
    [profile.company_name, switchTo, user.id],
  );
  const pickAll = useCallback(() => void switchTo(ALL_SPACES_VIEW), [switchTo]);
  return { state, pick, pickAll };
}

/**
 * The switcher's content as menu items (36.5): own companies, then the ones
 * the account works for with the role there; the active one ticked. Shared by
 * the top bar's switcher and, on phones, the profile menu.
 */
export function SpaceMenuGroups() {
  const t = useTranslations("spaces");
  const profile = useProfile();
  const { user } = useSession();
  const { spaces, active, all, canAdd } = useSpaces();
  const label = useSpaceLabel();
  const { state, pick, pickAll } = useSpacePick();
  const { own, foreign } = groupSpaces(spaces);
  const busy = state === "switching";
  const activeUnnamed = !all && needsName(active, profile.company_name, user.id);

  const row = (space: SpaceMembership) => {
    // In "All companies" none is the current one: each row switches into it.
    const current = !all && space.spaceId === active?.spaceId;
    const sub =
      space.role === "owner"
        ? needsName(space, profile.company_name, user.id)
          ? t("switcher.nameIt")
          : t("mineHint")
        : (() => {
            const role = space.jobTitle ?? t("switcher.roleWorker");
            const owner = space.companyName ? space.ownerName : null;
            return owner ? t("switcher.roleWith", { role, owner }) : role;
          })();
    return (
      <Menu.Item
        key={space.spaceId}
        closeOnClick={false}
        disabled={busy}
        onClick={() => !current && pick(space)}
        className={itemClass}
        data-testid="space-option"
      >
        <ToneStripe space={space} className="h-8" />
        <SpaceLogo space={space} className="size-8" />
        <span className="flex min-w-0 flex-1 flex-col text-left">
          <span className={cn("truncate", current && "font-semibold text-ink")}>{label(space)}</span>
          <span className="truncate text-xs text-ink-muted">{sub}</span>
        </span>
        {current ? (
          <CheckIcon aria-label={t("switcher.current")} className="size-4 shrink-0 text-violet" />
        ) : busy ? (
          <LoaderCircleIcon aria-hidden className="size-4 shrink-0 animate-spin text-ink-muted motion-reduce:animate-none" />
        ) : null}
      </Menu.Item>
    );
  };

  return (
    <>
      {spaces.length > 1 && (
        <Menu.Item
          closeOnClick={false}
          disabled={busy}
          onClick={() => !all && pickAll()}
          className={itemClass}
          data-testid="space-option-all"
        >
          <AllStripe className="h-8" />
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-hover text-ink-soft">
            <LayersIcon className="size-4" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col text-left">
            <span className={cn("truncate", all && "font-semibold text-ink")}>{t("all.label")}</span>
            <span className="truncate text-xs text-ink-muted">{t("all.hint")}</span>
          </span>
          {all && <CheckIcon aria-label={t("switcher.current")} className="size-4 shrink-0 text-violet" />}
        </Menu.Item>
      )}
      {own.length > 0 && (
        <Menu.Group>
          <Menu.GroupLabel className="micro-label px-3 py-1.5">{t("switcher.own")}</Menu.GroupLabel>
          {own.map(row)}
          {activeUnnamed && (
            <Menu.Item closeOnClick onClick={requestSpaceName} className={itemClass}>
              <PencilIcon aria-hidden className="ml-1 size-4 shrink-0 text-ink-muted" />
              {t("switcher.rename")}
            </Menu.Item>
          )}
        </Menu.Group>
      )}
      {foreign.length > 0 && (
        <Menu.Group>
          <Menu.GroupLabel className="micro-label px-3 py-1.5">{t("switcher.foreign")}</Menu.GroupLabel>
          {foreign.map(row)}
        </Menu.Group>
      )}
      {canAdd && (
        <>
          <Menu.Separator className="my-1.5 h-px bg-line" />
          <Menu.Item
            closeOnClick
            disabled={busy}
            onClick={requestSpaceCreate}
            className={itemClass}
            data-testid="space-add"
          >
            <span
              aria-hidden
              className="ml-1 grid size-8 shrink-0 place-items-center rounded-lg border border-dashed border-line-strong text-ink-soft"
            >
              <PlusIcon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col text-left">
              <span className="truncate">{t("switcher.add")}</span>
              <span className="truncate text-xs text-ink-muted">{t("switcher.addHint")}</span>
            </span>
          </Menu.Item>
        </>
      )}
      {state === "failed" && (
        <p role="alert" className="px-3 py-2 text-xs text-pink">
          {t("switcher.failed")}
        </p>
      )}
    </>
  );
}

/**
 * In the top bar between search and help (36.5): which company the person
 * works in, with its name and colour, and the way to another, and at the
 * bottom "Add a company" (38.1). For every account with an own space.
 * Cmd/Ctrl+Shift+F opens it. On phones the same list is in the profile menu.
 */
export function SpaceSwitcher({ className }: { className?: string }) {
  const t = useTranslations("spaces");
  const { active, foreign, shown, all } = useSpaces();
  const spaceLabel = useSpaceLabel();
  const tAll = useTranslations("spaces.all");
  const label = (space: SpaceMembership | null) => (all ? tAll("label") : spaceLabel(space));
  const isMac = useIsMac();
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useCloseOnErrorScreen(close);

  useEffect(() => {
    if (!shown || isPhone) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || !isSpaceSwitcherShortcut(event)) return;
      event.preventDefault();
      setOpen((wasOpen) => !wasOpen);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shown, isPhone]);

  if (!shown) return null;

  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        data-showcase-hide=""
        aria-label={t("switcher.open", { space: label(active) })}
        aria-keyshortcuts="Control+Shift+F Meta+Shift+F"
        title={isMac ? t("switcher.shortcutMac") : t("switcher.shortcut")}
        data-testid="space-switcher"
        className={cn(
          "inline-flex h-11 max-w-56 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-1.5 pr-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 mouse:h-9",
          foreign
            ? "border-teal/50 bg-teal/10 text-ink shadow-[0_0_18px_-6px_var(--color-teal)]"
            : "border-line bg-surface/60 text-ink-soft hover:text-ink",
          className,
        )}
      >
        {all ? (
          <>
            <AllStripe className="ml-1 h-5" />
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-hover text-ink-soft mouse:size-6">
              <LayersIcon className="size-3.5" />
            </span>
          </>
        ) : (
          <>
            <ToneStripe space={active} className="ml-1 h-5" />
            <SpaceLogo space={active} className="size-7 mouse:size-6" />
          </>
        )}
        <span className="truncate" data-testid="space-current">
          {label(active)}
        </span>
        <ChevronsUpDownIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-popover">
          <Menu.Popup
            className={cn(
              "w-80 origin-(--transform-origin) rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none",
              "transition-[opacity,scale] duration-(--motion-fast) data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
            )}
          >
            <p className="flex items-center justify-between gap-3 px-3 pt-1.5 pb-1 text-sm font-semibold text-ink">
              <span className="flex items-center gap-2">
                <Building2Icon aria-hidden className="size-4 text-ink-muted" />
                {t("switcher.title")}
              </span>
              <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 font-sans text-xs font-medium text-ink-muted mouse:inline">
                {isMac ? t("switcher.shortcutMac") : t("switcher.shortcut")}
              </kbd>
            </p>
            <SpaceMenuGroups />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/**
 * In a company: a teal line along the top of the bar, and on phones the
 * company's name next to the logo, so it is always clear where one is.
 */
export function SpaceStripe() {
  const { foreign } = useSpaces();
  if (!foreign) return null;
  return (
    <span
      aria-hidden
      data-testid="space-stripe"
      className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-teal shadow-[0_0_12px_var(--color-teal)]"
    />
  );
}

export function SpaceBadge({ className }: { className?: string }) {
  const t = useTranslations("spaces");
  const { active, foreign, all } = useSpaces();
  const label = useSpaceLabel();
  if (all) {
    return (
      <span
        data-testid="space-badge-all"
        className={cn(
          "inline-flex h-7 min-w-0 max-w-40 items-center gap-1.5 rounded-full border border-line bg-surface-hover px-2 text-xs font-semibold text-ink-soft",
          className,
        )}
      >
        <LayersIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{t("all.label")}</span>
      </span>
    );
  }
  if (!foreign) return null;
  return (
    <span
      title={t("badge", { space: label(active) })}
      className={cn(
        "inline-flex h-7 min-w-0 max-w-40 items-center gap-1.5 rounded-full border border-teal/50 bg-teal/10 px-2 text-xs font-semibold text-teal",
        className,
      )}
    >
      <Building2Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{label(active)}</span>
    </span>
  );
}

/** For the profile menu on phones: the switcher's list under its own heading. */
export function PhoneSpaceSection({ separator }: { separator: ReactNode }) {
  const { shown } = useSpaces();
  const isPhone = useIsPhone();
  if (!shown || !isPhone) return null;
  return (
    <>
      <SpaceMenuGroups />
      {separator}
    </>
  );
}
