"use client";

import { useTranslations } from "next-intl";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { PriceListsView } from "./price-lists-view";

type Props = {
  /** null = closed, "all" = the overview, an id = that list. */
  target: string | null;
  onTarget: (next: string | null) => void;
};

/** Pipeline → Price lists: the overview of the company's lists and the editor, in one big window. */
export function PriceListsDialog({ target, onTarget }: Props) {
  const t = useTranslations("priceLists");
  return (
    <ResponsiveDialog
      open={target !== null}
      onOpenChange={(open) => !open && onTarget(null)}
      title={t("title")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,72rem)]"
    >
      {target !== null && <PriceListsView target={target} onTarget={onTarget} />}
    </ResponsiveDialog>
  );
}
