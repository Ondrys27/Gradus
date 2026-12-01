"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  PencilLineIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SeparatorHorizontalIcon,
  SmartphoneIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SortableList } from "@/features/contacts/sortable-list";
import { bottomNavKeysFor, type NavItem, type NavKey } from "@/components/layout/nav-items";
import { navGroupHeading } from "@/components/layout/nav-group-heading";
import { useNavAccess, useNavItems } from "@/components/layout/use-nav";
import { useNavPrefs, useSaveNavPrefs } from "@/components/layout/use-nav-prefs";
import {
  addDivider,
  arrayMove,
  bottomBarKeys,
  customEntries,
  dividerLabel,
  EMPTY_NAV_PREFS,
  isDefaultNavPrefs,
  isDivider,
  MAX_GROUP_NAME,
  MAX_PINNED,
  moveGroup,
  NAV_ALWAYS,
  navEditorGroups,
  removeDivider,
  renameDivider,
  renameGroup,
  reorderInGroup,
  setCustomEntries,
  setNavMode,
  toggleHidden,
  togglePinned,
  type NavHomeGroup,
  type NavMode,
  type NavPrefs,
} from "@/components/layout/nav-prefs";
import { cn } from "@/lib/utils";
import { MenuPreview } from "./menu-preview";

/**
 * Settings → Appearance → Menu (30.9, 32.2): how the menu is arranged. Two
 * ways at the top, each with a small picture: "By groups" (the default: the
 * four groups, reordered inside and among themselves, renamed, with pinned
 * and hidden sections) and "My own order" (one flat list dragged into
 * place, hidden with the eye, with dividers of the person's own naming
 * dropped anywhere in it). A live preview of the sidebar and the phone bar
 * stands beside it; the four sections the phone bar takes are marked in the
 * rows. Saved at once; "Restore default" undoes it all. A hidden section
 * stays reachable by its address and through search.
 */
export function MenuSettings() {
  const { all } = useNavItems();
  const access = useNavAccess();
  const prefs = useNavPrefs();
  const { mutate: save } = useSaveNavPrefs();
  return (
    <div data-tutorial="settings-menu">
      <MenuEditor items={all} prefs={prefs} barDefaults={bottomNavKeysFor(access)} onChange={save} />
    </div>
  );
}

/**
 * The menu editor itself: the person's own in Settings, and the default an
 * owner sets for a worker in the worker's "Their environment" (32.1).
 */
export function MenuEditor({
  items,
  prefs,
  barDefaults,
  onChange,
  disabled = false,
  tutorial,
}: {
  items: readonly NavItem[];
  prefs: NavPrefs;
  /** The phone bar's own order of this account before any pin (groups mode). */
  barDefaults: readonly NavKey[];
  onChange: (next: NavPrefs) => void;
  disabled?: boolean;
  /** The guide's name for this editor (`data-tutorial`), when it has one of its own. */
  tutorial?: string;
}) {
  const t = useTranslations("settings.menu");
  const update = (next: NavPrefs) => {
    if (next !== prefs && !disabled) onChange(next);
  };
  const inBar = new Set(
    bottomBarKeys(
      barDefaults,
      prefs,
      items.map((item) => item.key),
    ),
  );

  return (
    <div className="flex flex-col gap-5" data-tutorial={tutorial} data-menu-mode={prefs.mode}>
      <ModeSwitch mode={prefs.mode} disabled={disabled} onChange={(mode) => update(setNavMode(prefs, mode, items))} />

      <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-6">
        <div className="min-w-0 flex-1">
          {prefs.mode === "custom" ? (
            <CustomEditor items={items} prefs={prefs} inBar={inBar} disabled={disabled} onChange={update} />
          ) : (
            <GroupsEditor items={items} prefs={prefs} inBar={inBar} disabled={disabled} onChange={update} />
          )}
        </div>
        <MenuPreview
          items={items}
          prefs={prefs}
          barDefaults={barDefaults}
          className="md:sticky md:top-24 md:w-44 md:shrink-0"
        />
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-[13px] leading-5 text-ink-muted">
          {t("barHint")} {prefs.mode === "groups" && t("pinnedHint", { max: MAX_PINNED })} {t("homeHint")}
        </p>
        <Button
          variant="outline"
          size="sm"
          data-testid="menu-reset"
          disabled={disabled || isDefaultNavPrefs(prefs)}
          onClick={() => onChange(EMPTY_NAV_PREFS)}
        >
          {t("reset")}
        </Button>
      </div>
    </div>
  );
}

/** "By groups" or "My own order": two cards, each with a small picture of the menu it makes. */
function ModeSwitch({
  mode,
  disabled,
  onChange,
}: {
  mode: NavMode;
  disabled: boolean;
  onChange: (mode: NavMode) => void;
}) {
  const t = useTranslations("settings.menu.mode");
  const options: NavMode[] = ["groups", "custom"];
  return (
    <div role="radiogroup" aria-label={t("label")} className="grid gap-3 sm:grid-cols-2">
      {options.map((option) => {
        const checked = option === mode;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            data-testid={`menu-mode-${option}`}
            onClick={() => onChange(option)}
            className={cn(
              "flex min-h-20 cursor-pointer items-center gap-4 rounded-2xl border p-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
              checked
                ? "border-violet/60 bg-violet/10 shadow-glow"
                : "border-line bg-canvas-deep/40 hover:border-line-strong",
            )}
          >
            <ModePicture mode={option} active={checked} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className={cn("text-sm font-semibold", checked ? "text-ink" : "text-ink-soft")}>
                {t(`${option}.title`)}
              </span>
              <span className="text-xs leading-4 text-ink-muted">{t(`${option}.description`)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A tiny schematic of a menu: headed clusters, or one even list. */
function ModePicture({ mode, active }: { mode: NavMode; active: boolean }) {
  const line = cn("h-1 rounded-full", active ? "bg-ink-soft/80" : "bg-ink-muted/50");
  const head = cn("h-0.5 w-4 rounded-full", active ? "bg-violet" : "bg-ink-muted/40");
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-14 w-12 shrink-0 flex-col justify-center gap-[3px] rounded-lg border px-2",
        active ? "border-violet/40 bg-canvas/60" : "border-line bg-canvas/40",
      )}
    >
      {mode === "groups" ? (
        <>
          <span className={head} />
          <span className={cn(line, "w-7")} />
          <span className={cn(line, "w-6")} />
          <span className={cn(head, "mt-1")} />
          <span className={cn(line, "w-7")} />
          <span className={cn(line, "w-5")} />
        </>
      ) : (
        <>
          <span className={cn(line, "w-7")} />
          <span className={cn(line, "w-6")} />
          <span className={cn(line, "w-7")} />
          <span className={cn(line, "w-5")} />
          <span className={cn(line, "w-7")} />
          <span className={cn(line, "w-6")} />
        </>
      )}
    </span>
  );
}

type EditorProps = {
  items: readonly NavItem[];
  prefs: NavPrefs;
  inBar: ReadonlySet<NavKey>;
  disabled: boolean;
  onChange: (next: NavPrefs) => void;
};

/** Groups mode: the four groups (and the pinned ones), each a list dragged into order. */
function GroupsEditor({ items, prefs, inBar, disabled, onChange }: EditorProps) {
  const t = useTranslations("settings.menu");
  const tNav = useTranslations("nav");
  const groups = navEditorGroups(items, prefs);
  const homes = groups.filter((group) => group.home);
  const pinFull = prefs.pinned.length >= MAX_PINNED;

  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => {
        const neighbours: NavKey[] = group.items.map((item) => item.key);
        const homeIndex = group.home ? homes.indexOf(group) : -1;
        return (
          <section
            key={group.key}
            aria-label={navGroupHeading(group, tNav) ?? tNav("groups.pinned")}
            data-menu-group={group.key}
            className="flex flex-col gap-1"
          >
            <div className="flex min-h-11 items-center md:min-h-9 gap-1 px-1">
              {group.home ? (
                <GroupName
                  home={group.home}
                  name={prefs.groupNames[group.home] ?? null}
                  fallback={tNav(`groups.${group.home}`)}
                  disabled={disabled}
                  onRename={(name) => onChange(renameGroup(prefs, group.home!, name))}
                />
              ) : (
                <span className="micro-label flex-1 text-ink-muted/80">{tNav("groups.pinned")}</span>
              )}
              {group.home && (
                <div className="flex shrink-0 items-center">
                  <RowButton
                    label={t("groupUp", { name: navGroupHeading(group, tNav) ?? "" })}
                    disabled={disabled || homeIndex <= 0}
                    testId={`menu-group-up-${group.home}`}
                    onClick={() => onChange(moveGroup(prefs, group.home!, -1))}
                  >
                    <ChevronUpIcon aria-hidden />
                  </RowButton>
                  <RowButton
                    label={t("groupDown", { name: navGroupHeading(group, tNav) ?? "" })}
                    disabled={disabled || homeIndex === homes.length - 1}
                    testId={`menu-group-down-${group.home}`}
                    onClick={() => onChange(moveGroup(prefs, group.home!, 1))}
                  >
                    <ChevronDownIcon aria-hidden />
                  </RowButton>
                </div>
              )}
            </div>
            <SortableList
              items={group.items.map((item) => ({ id: item.key, item }))}
              nameOf={({ item }) => tNav(item.key)}
              className="gap-0"
              onReorder={(activeId, overId) => {
                const from = neighbours.indexOf(activeId as NavKey);
                const to = neighbours.indexOf(overId as NavKey);
                if (from >= 0 && to >= 0) onChange(reorderInGroup(prefs, arrayMove(neighbours, from, to)));
              }}
              renderItem={({ item }, handle) => {
                const hidden = prefs.hidden.includes(item.key);
                const pinned = prefs.pinned.includes(item.key);
                const name = tNav(item.key);
                return (
                  <ItemRow item={item} hidden={hidden} inBar={inBar.has(item.key)} handle={handle}>
                    <RowButton
                      label={pinned ? t("unpin", { name }) : t("pin", { name })}
                      disabled={disabled || (!pinned && pinFull) || hidden}
                      pressed={pinned}
                      testId={`menu-pin-${item.key}`}
                      onClick={() => onChange(togglePinned(prefs, item.key))}
                    >
                      {pinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
                    </RowButton>
                    <HideButton item={item} hidden={hidden} disabled={disabled} prefs={prefs} onChange={onChange} />
                  </ItemRow>
                );
              }}
            />
          </section>
        );
      })}
    </div>
  );
}

/** Custom mode: one list of sections and dividers, dragged into any order. */
function CustomEditor({ items, prefs, inBar, disabled, onChange }: EditorProps) {
  const t = useTranslations("settings.menu");
  const tNav = useTranslations("nav");
  const entries = customEntries(items, prefs);
  const byKey = new Map(items.map((item) => [item.key, item]));
  // A divider just added gets the keyboard, so its name is typed at once.
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const rows = entries.map((entry, index) => ({
    id: isDivider(entry) ? `divider-${index}` : entry,
    entry,
    index,
  }));

  return (
    <div className="flex flex-col gap-3">
      <SortableList
        items={rows}
        nameOf={(row) => (isDivider(row.entry) ? dividerLabel(row.entry) : tNav(row.entry as NavKey))}
        className="gap-0"
        onReorder={(activeId, overId) => {
          const from = rows.findIndex((row) => row.id === activeId);
          const to = rows.findIndex((row) => row.id === overId);
          if (from >= 0 && to >= 0) {
            setFocusIndex(null);
            onChange(setCustomEntries(prefs, arrayMove(entries, from, to)));
          }
        }}
        renderItem={(row, handle) => {
          if (isDivider(row.entry)) {
            return (
              <DividerRow
                index={row.index}
                label={dividerLabel(row.entry)}
                autoFocus={focusIndex === row.index}
                disabled={disabled}
                handle={handle}
                onRename={(label) => {
                  setFocusIndex(null);
                  onChange(renameDivider(prefs, items, row.index, label));
                }}
                onRemove={() => {
                  setFocusIndex(null);
                  onChange(removeDivider(prefs, items, row.index));
                }}
              />
            );
          }
          const item = byKey.get(row.entry as NavKey);
          if (!item) return null;
          const hidden = prefs.hidden.includes(item.key);
          return (
            <ItemRow item={item} hidden={hidden} inBar={inBar.has(item.key)} handle={handle}>
              <HideButton item={item} hidden={hidden} disabled={disabled} prefs={prefs} onChange={onChange} />
            </ItemRow>
          );
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="menu-add-divider"
        disabled={disabled}
        className="self-start text-ink-soft"
        onClick={() => {
          setFocusIndex(entries.length);
          onChange(addDivider(prefs, items, t("dividerDefault")));
        }}
      >
        <PlusIcon aria-hidden data-icon="inline-start" />
        {t("addDivider")}
      </Button>
    </div>
  );
}

/** One section of the editor: its icon and name, "in the bar" when the phone bar takes it, and its buttons. */
function ItemRow({
  item,
  hidden,
  inBar,
  handle,
  children,
}: {
  item: NavItem;
  hidden: boolean;
  inBar: boolean;
  handle: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("settings.menu");
  const tNav = useTranslations("nav");
  return (
    <div
      data-menu-row={item.key}
      data-in-bar={inBar ? "" : undefined}
      className={cn(
        "flex min-h-12 items-center gap-2 rounded-xl py-1 pr-1 pl-0.5",
        hidden && "text-ink-muted",
      )}
    >
      {handle}
      <item.icon aria-hidden className={cn("size-5 shrink-0", hidden ? "opacity-50" : "text-ink-soft")} />
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="line-clamp-2 text-sm font-medium break-words">{tNav(item.key)}</span>
        {hidden && <span className="text-xs text-ink-muted">{t("hiddenBadge")}</span>}
        {inBar && !hidden && (
          <span
            className="inline-flex items-center gap-1 rounded-full border border-teal/40 bg-teal/10 px-1.5 py-px text-[10px] font-semibold tracking-wide text-teal uppercase"
            title={t("inBarTitle")}
          >
            <SmartphoneIcon aria-hidden className="size-3" />
            {t("inBar")}
          </span>
        )}
      </span>
      <div className="flex shrink-0 items-center gap-0.5">{children}</div>
    </div>
  );
}

function HideButton({
  item,
  hidden,
  disabled,
  prefs,
  onChange,
}: {
  item: NavItem;
  hidden: boolean;
  disabled: boolean;
  prefs: NavPrefs;
  onChange: (next: NavPrefs) => void;
}) {
  const t = useTranslations("settings.menu");
  const tNav = useTranslations("nav");
  const name = tNav(item.key);
  return (
    <RowButton
      label={hidden ? t("show", { name }) : t("hide", { name })}
      disabled={disabled || item.key === NAV_ALWAYS}
      pressed={hidden}
      testId={`menu-hide-${item.key}`}
      onClick={() => onChange(toggleHidden(prefs, item.key))}
    >
      {hidden ? <EyeIcon aria-hidden /> : <EyeOffIcon aria-hidden />}
    </RowButton>
  );
}

/** A divider of the custom list: its name is typed right in the row; the cross removes it. */
function DividerRow({
  index,
  label,
  autoFocus,
  disabled,
  handle,
  onRename,
  onRemove,
}: {
  index: number;
  label: string;
  autoFocus: boolean;
  disabled: boolean;
  handle: ReactNode;
  onRename: (label: string) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("settings.menu");
  const [draft, setDraft] = useState(label);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter and Escape settle the edit themselves; the blur they cause must not save again.
  const settled = useRef(false);
  useEffect(() => setDraft(label), [label]);
  useEffect(() => {
    if (autoFocus) inputRef.current?.select();
  }, [autoFocus]);
  const commit = (value: string) => {
    if (value.trim() !== label) onRename(value);
  };
  return (
    <div
      data-menu-divider={index}
      className="mt-1 flex min-h-11 items-center gap-2 rounded-xl py-1 pr-1 pl-0.5"
    >
      {handle}
      <SeparatorHorizontalIcon aria-hidden className="size-4 shrink-0 text-violet/80" />
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <span className="sr-only">{t("dividerName")}</span>
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={MAX_GROUP_NAME}
          disabled={disabled}
          data-testid={`menu-divider-${index}`}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => {
            settled.current = false;
          }}
          onBlur={() => {
            if (!settled.current) commit(draft);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              settled.current = true;
              commit(draft);
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              settled.current = true;
              setDraft(label);
              event.currentTarget.blur();
            }
          }}
          className="micro-label min-w-0 flex-1 border-b border-dashed border-line-strong bg-transparent py-1 text-ink outline-none placeholder:text-ink-muted/60 focus-visible:border-violet"
          placeholder={t("dividerPlaceholder")}
        />
        <span aria-hidden className="h-px flex-1 bg-line/70" />
      </label>
      <RowButton
        label={t("removeDivider", { name: label })}
        disabled={disabled}
        testId={`menu-divider-remove-${index}`}
        onClick={onRemove}
      >
        <XIcon aria-hidden />
      </RowButton>
    </div>
  );
}

/** The heading of a group in the editor; a click on the pencil lets the person rename it. */
function GroupName({
  home,
  name,
  fallback,
  disabled,
  onRename,
}: {
  home: NavHomeGroup;
  name: string | null;
  fallback: string;
  disabled: boolean;
  onRename: (name: string) => void;
}) {
  const t = useTranslations("settings.menu");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name ?? "");
  // Enter and Escape close the field themselves; the blur of the vanishing input must not save again.
  const settled = useRef(false);
  const shown = name ?? fallback;
  const start = () => {
    setDraft(name ?? "");
    settled.current = false;
    setEditing(true);
  };
  const commit = (value: string) => {
    if (settled.current) return;
    settled.current = true;
    setEditing(false);
    if (value.trim() !== (name ?? "")) onRename(value);
  };
  const cancel = () => {
    settled.current = true;
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        maxLength={MAX_GROUP_NAME}
        aria-label={t("groupName", { name: fallback })}
        data-testid={`menu-group-name-${home}`}
        placeholder={fallback}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(draft);
          } else if (event.key === "Escape") {
            cancel();
          }
        }}
        className="micro-label min-w-0 flex-1 border-b border-dashed border-violet bg-transparent py-1 text-ink outline-none placeholder:text-ink-muted/60"
      />
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      data-testid={`menu-group-rename-${home}`}
      aria-label={t("renameGroup", { name: shown })}
      title={t("renameGroup", { name: shown })}
      onClick={start}
      className="group flex min-h-11 min-w-0 md:min-h-9 flex-1 cursor-pointer items-center gap-1.5 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
    >
      <span className={cn("micro-label truncate", name ? "text-ink" : "text-ink-muted/80")}>{shown}</span>
      <PencilLineIcon
        aria-hidden
        className="size-3.5 shrink-0 text-ink-muted/60 opacity-70 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      />
    </button>
  );
}

/** One icon button of a row: its name is the tooltip. */
function RowButton({
  label,
  disabled,
  pressed,
  testId,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  testId: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={cn("text-ink-muted hover:text-ink", pressed && "text-violet hover:text-violet")}
    >
      {children}
    </Button>
  );
}

