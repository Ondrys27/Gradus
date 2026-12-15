"use client";

import { useTranslations } from "next-intl";
import type { ColumnDef } from "./list-view";

/** The heading of a column: the user's own label for a field, else the built-in name. */
export function useColumnLabel(tableLabel?: string): (def: ColumnDef) => string {
  const t = useTranslations("contacts.list");
  const tView = useTranslations("contacts.view");
  return (def) => {
    if (def.field) return def.field.label;
    switch (def.key) {
      case "name":
        return t("name");
      case "phone":
        return t("phone");
      case "email":
        return t("email");
      case "lastContact":
        return t("lastContact");
      case "table":
        return tableLabel ?? t("table");
      default:
        return tView(`columns.${def.key}`);
    }
  };
}
