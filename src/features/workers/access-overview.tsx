"use client";

import { useTranslations } from "next-intl";
import { accessOverview, type AccessValue } from "./data-scope";
import { sectionNavKey } from "./access-summary";
import type { GrantSection } from "./permissions-catalog";

/**
 * The rights in plain words under the editor (32.1): "Honza will see:
 * Milestones (all), Contacts (read only)… Won't see: Finance, Company."
 */
export function AccessOverviewText({
  value,
  personName,
}: {
  value: AccessValue;
  personName: string | null;
}) {
  const t = useTranslations("workers.permissions.summary");
  const tNav = useTranslations("nav");
  const tPermissions = useTranslations("workers.permissions");
  const overview = accessOverview(value);
  const name = (section: GrantSection) =>
    section === "invoices"
      ? tPermissions("sections.invoices")
      : tNav(sectionNavKey(section) as "dashboard");

  const seen = overview.seen
    .map((line) =>
      t("item", {
        section: name(line.section),
        what: line.parts.map((part) => t(`parts.${part}`)).join(", "),
      }),
    )
    .join(", ");
  const hidden = overview.hidden.map(name).join(", ");

  return (
    <div
      className="flex flex-col gap-1 rounded-2xl border border-line bg-canvas-deep/40 p-3 text-sm"
      data-testid="rights-overview"
      aria-live="polite"
    >
      <p className="text-ink">
        <span className="font-medium">
          {personName ? t("sees", { name: personName }) : t("seesNoName")}
        </span>{" "}
        {seen || t("nothing")}
      </p>
      {hidden && (
        <p className="text-ink-soft">
          <span className="font-medium">
            {personName ? t("hidden", { name: personName }) : t("hiddenNoName")}
          </span>{" "}
          {hidden}
        </p>
      )}
    </div>
  );
}
