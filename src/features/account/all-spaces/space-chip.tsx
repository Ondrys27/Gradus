"use client";

import { Menu } from "@base-ui/react/menu";
import { Building2Icon, CheckIcon, ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toneFill, toneSoft, type Tone } from "@/components/ui/tone";
import { useSpaceLabel } from "@/components/layout/space-switcher";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useSession } from "../queries";
import { useSpaceFilter } from "./queries";

/** The company of a row in "All companies" (36.6): its name in its colour. */
export function SpaceChip({ spaceId, className }: { spaceId: string | null | undefined; className?: string }) {
  const { spaces, user } = useSession();
  const { tones } = useSpaceFilter();
  const label = useSpaceLabel();
  const id = spaceId ?? user.id;
  const space = spaces.find((entry) => entry.spaceId === id) ?? null;
  const tone: Tone = tones.get(id) ?? "neutral";
  return (
    <span
      data-testid="space-chip"
      data-tone={tone}
      className={cn(
        "inline-flex h-6 max-w-40 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-semibold",
        toneSoft[tone],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", toneFill[tone])} />
      <span className="truncate">{label(space)}</span>
    </span>
  );
}

const itemClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm text-ink-soft outline-none select-none mouse:min-h-10 data-highlighted:bg-surface-hover data-highlighted:text-ink data-disabled:cursor-not-allowed data-disabled:opacity-60";

/**
 * The filter "Companies": tick only some. Kept on this device, shared by the
 * dashboard, Tasks, Calendar and the bell; the last ticked one stays.
 */
export function SpaceFilter({ className }: { className?: string }) {
  const t = useTranslations("spaces.all");
  const settings = useFormatSettings();
  const { spaces, shown, isShown, tones, toggle } = useSpaceFilter();
  const label = useSpaceLabel();
  const partial = shown.length < spaces.length;
  return (
    <Menu.Root>
      <Menu.Trigger
        data-testid="space-filter"
        className={cn(
          "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 mouse:h-9",
          partial ? "border-violet/50 bg-violet/10 text-ink" : "border-line bg-surface/60 text-ink-soft hover:text-ink",
          className,
        )}
      >
        <Building2Icon aria-hidden className="size-4" />
        {partial
          ? t("filterSome", {
              shown: formatNumber(shown.length, {}, settings),
              total: formatNumber(spaces.length, {}, settings),
            })
          : t("filter")}
        <ChevronDownIcon aria-hidden className="size-4 text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-popover">
          <Menu.Popup
            className={cn(
              "w-72 origin-(--transform-origin) rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none",
              "transition-[opacity,scale] duration-(--motion-fast) data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
            )}
          >
            <p className="micro-label px-3 py-1.5">{t("filterTitle")}</p>
            {spaces.map((space) => {
              const checked = isShown(space.spaceId);
              const last = checked && shown.length === 1;
              const tone = tones.get(space.spaceId) ?? "neutral";
              return (
                <Menu.CheckboxItem
                  key={space.spaceId}
                  checked={checked}
                  disabled={last}
                  closeOnClick={false}
                  onCheckedChange={() => toggle(space.spaceId)}
                  className={itemClass}
                  data-testid="space-filter-option"
                  title={last ? t("filterLast") : undefined}
                >
                  <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", toneFill[tone])} />
                  <span className="min-w-0 flex-1 truncate">{label(space)}</span>
                  <Menu.CheckboxItemIndicator keepMounted className="grid size-5 place-items-center rounded-md border border-line data-checked:border-violet data-checked:bg-violet/15">
                    {checked && <CheckIcon aria-hidden className="size-3.5 text-violet" />}
                  </Menu.CheckboxItemIndicator>
                </Menu.CheckboxItem>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
