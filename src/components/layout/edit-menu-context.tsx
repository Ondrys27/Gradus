"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { ContextMenu } from "@base-ui/react/context-menu";
import { SlidersHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";

/** Where the menu is arranged: Settings → Appearance → Menu, the section lit up on arrival. */
export const EDIT_MENU_HREF = "/app/nastaveni/vzhled?focus=settings-menu";

/**
 * Right-click (or a long press on a phone) anywhere on the menu: one item,
 * "Edit menu", that leads to Settings (32.2). The menu itself gains nothing
 * visible; the arrangement is made in Settings only.
 */
export function EditMenuContext({ children }: { children: ReactElement<Record<string, unknown>> }) {
  const t = useTranslations("nav");
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={children}
        // iOS would otherwise offer its own link preview on the long press.
        className="[-webkit-touch-callout:none]"
      />
      <ContextMenu.Portal>
        <ContextMenu.Positioner className="z-popover">
          <ContextMenu.Popup
            data-testid="edit-menu-context"
            className="min-w-48 rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none"
          >
            <ContextMenu.LinkItem
              render={<Link href={EDIT_MENU_HREF} prefetch={false} />}
              className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[15px] text-ink-soft outline-none select-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9 [&_svg]:size-4"
            >
              <SlidersHorizontalIcon aria-hidden />
              {t("editMenu")}
            </ContextMenu.LinkItem>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
