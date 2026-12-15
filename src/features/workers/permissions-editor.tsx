"use client";

import { useId, useState } from "react";
import { ChevronDownIcon, EyeIcon, LayoutTemplateIcon, LockIcon, SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useContactTables } from "@/features/contacts/queries";
import { useStages } from "@/features/pipeline/queries";
import { cn } from "@/lib/utils";
import {
  everythingAccess,
  extraActions,
  grantedCount,
  sectionMode,
  setSectionMode,
  templateAccess,
  templateOfAccess,
  type AccessValue,
  type DataScope,
  type SectionMode,
} from "./data-scope";
import { AccessOverviewText } from "./access-overview";
import {
  PERMISSION_CATALOG,
  PERMISSION_TEMPLATES,
  SCOPE_ACTION,
  grantAllows,
  toggleGrant,
  type CatalogSection,
  type GrantSection,
  type PermissionTemplate,
} from "./permissions-catalog";

type Props = {
  value: AccessValue;
  /** `template` is set when one click of a template (or "Everything") filled the rights. */
  onChange: (value: AccessValue, template?: PermissionTemplate) => void;
  disabled?: boolean;
  /** Shows the rights without switches that change them (the person's own view). */
  readOnly?: boolean;
  /** Shown under the title, e.g. that a change applies at once. */
  hint?: string;
  /** Who the summary speaks of ("Honza will see: …"); without a name it says "They will see". */
  personName?: string | null;
  /** "View as Honza": shown when given (the person has a record to look through). */
  onPreview?: () => void;
};

/** Templates offered under "Choose by template" ("Everything" has a button of its own). */
const TEMPLATE_CHOICES = PERMISSION_TEMPLATES.filter((template) => template !== "all");

/**
 * What a worker may do in the owner's space (32.1). Two big buttons on top:
 * "Everything" and "Choose by template". Then every section in the order of
 * the menu with three states, Off · All · Selected: switching a section on is
 * always all of it (the worker sees it and may do everything there at once);
 * switching a finer right off, or seeing only some tables or stages, makes it
 * "Selected" by itself. Under them the whole thing in plain words, and "View
 * as …" to check it through the worker's eyes.
 */
export function PermissionsEditor({
  value,
  onChange,
  disabled,
  readOnly,
  hint,
  personName,
  onPreview,
}: Props) {
  const t = useTranslations("workers.permissions");
  const tables = useContactTables();
  const stages = useStages();
  const tableRefs = tables.data ?? [];
  const template = templateOfAccess(value, tableRefs);
  const locked = Boolean(disabled || readOnly);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesId = useId();

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled} data-testid="rights-editor">
      <legend className="mb-1 text-sm font-medium text-ink">{t("title")}</legend>
      <p className="-mt-1 text-xs text-ink-muted">{hint ?? t("hint")}</p>

      {!readOnly && (
        <div className="flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <BigChoice
              icon={<SparklesIcon aria-hidden className="size-5" />}
              title={t("everything.title")}
              description={t("everything.description")}
              selected={template === "all"}
              disabled={locked}
              testId="rights-everything"
              onClick={() => onChange(everythingAccess(), "all")}
            />
            <BigChoice
              icon={<LayoutTemplateIcon aria-hidden className="size-5" />}
              title={t("byTemplate.title")}
              description={
                template && template !== "all"
                  ? t("byTemplate.current", { template: t(`templates.${template}`) })
                  : t("byTemplate.description")
              }
              selected={templatesOpen || (template !== null && template !== "all")}
              disabled={locked}
              testId="rights-templates-open"
              expanded={templatesOpen}
              controls={templatesId}
              onClick={() => setTemplatesOpen((open) => !open)}
            />
          </div>
          {templatesOpen && (
            <div
              id={templatesId}
              role="radiogroup"
              aria-label={t("templates.label")}
              className="flex flex-wrap gap-1.5"
            >
              {TEMPLATE_CHOICES.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={template === option}
                  data-testid={`rights-template-${option}`}
                  disabled={locked}
                  onClick={() => onChange(templateAccess(option, tableRefs), option)}
                  className={cn(
                    "flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border px-3 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default mouse:min-h-9",
                    template === option
                      ? "border-violet/50 bg-violet/20 text-ink"
                      : "border-line text-ink-soft hover:text-ink",
                  )}
                >
                  <span className="text-sm font-medium">{t(`templates.${option}`)}</span>
                  <span className="text-xs text-ink-muted">{t(`templateHints.${option}`)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <ul className="flex flex-col" data-testid="rights-sections">
        {PERMISSION_CATALOG.map((section) => (
          <SectionRow
            key={section.key}
            section={section}
            value={value}
            locked={locked}
            tables={tables.data ?? []}
            stages={stages.data ?? []}
            onChange={(next) => onChange(next)}
          />
        ))}
      </ul>

      <AccessOverviewText value={value} personName={personName ?? null} />

      {onPreview && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          data-testid="rights-preview"
          onClick={onPreview}
        >
          <EyeIcon aria-hidden />
          {personName ? t("preview.as", { name: personName }) : t("preview.asWorker")}
        </Button>
      )}
    </fieldset>
  );
}

function BigChoice({
  icon,
  title,
  description,
  selected,
  disabled,
  testId,
  expanded,
  controls,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  selected: boolean;
  disabled: boolean;
  testId: string;
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={expanded === undefined ? selected : undefined}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-16 cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default disabled:opacity-60",
        selected ? "border-violet/60 bg-violet/10" : "border-line hover:border-line-strong",
      )}
    >
      <span className="mt-0.5 shrink-0 text-violet">{icon}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="text-xs text-ink-muted">{description}</span>
      </span>
    </button>
  );
}

function useSectionName() {
  const tNav = useTranslations("nav");
  const t = useTranslations("workers.permissions");
  return (section: CatalogSection) =>
    section.key === "invoices" ? t("sections.invoices") : tNav(section.nav);
}

type Named = { id: string; name: string };

function SectionRow({
  section,
  value,
  locked,
  tables,
  stages,
  onChange,
}: {
  section: CatalogSection;
  value: AccessValue;
  locked: boolean;
  tables: readonly Named[];
  stages: readonly Named[];
  onChange: (value: AccessValue) => void;
}) {
  const t = useTranslations("workers.permissions");
  const nameOf = useSectionName();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const name = nameOf(section);
  const rowClass = "border-t border-line py-2.5";

  if ("fixed" in section && section.fixed) {
    return (
      <li className={cn(rowClass, "flex min-h-11 items-center justify-between gap-3")}>
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-medium text-ink">{name}</span>
          <span className="text-xs text-ink-muted">{t(`fixed.${section.key}`)}</span>
        </span>
        <span
          className="flex shrink-0 items-center gap-1 text-xs text-ink-muted"
          title={t(`fixed.${section.fixed}`)}
        >
          <LockIcon aria-hidden className="size-3.5" />
          {t(`fixed.${section.fixed}`)}
        </span>
      </li>
    );
  }

  const key = section.key as GrantSection;
  const mode = sectionMode(value, key);
  const extra = extraActions(key);
  const scoped = extra.includes(SCOPE_ACTION);
  const switches = extra.filter((action) => action !== SCOPE_ACTION);
  const count = grantedCount(value.grants, key);
  const showDetails = open && mode !== "off";
  const hasDetails = extra.length > 0 || key === "contacts" || key === "cold_calling";

  const status =
    mode === "off"
      ? t("mode.offHint")
      : mode === "all"
        ? t("mode.allHint")
        : count.granted === 0
          ? t("mode.readOnlyHint")
          : count.granted === count.total
            ? t("mode.narrowedHint")
            : t("mode.selectedHint", { count: count.granted, total: count.total });

  function choose(next: SectionMode) {
    if (next === "selected") {
      // "Selected" opens the finer rights; from off it starts from all of them.
      if (mode === "off") onChange(setSectionMode(value, key, "all"));
      setOpen(true);
      return;
    }
    if (next === mode) return;
    onChange(setSectionMode(value, key, next));
    if (next === "off") setOpen(false);
  }

  return (
    <li className={rowClass} data-rights-section={key} data-rights-mode={mode}>
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1.5">
        {hasDetails ? (
          <button
            type="button"
            aria-expanded={showDetails}
            aria-controls={panelId}
            disabled={mode === "off"}
            aria-label={showDetails ? t("collapse", { section: name }) : t("expand", { section: name })}
            onClick={() => setOpen((current) => !current)}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default disabled:opacity-30 mouse:size-8"
          >
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-4 transition-transform motion-reduce:transition-none",
                !showDetails && "-rotate-90",
              )}
            />
          </button>
        ) : (
          <span className="size-11 shrink-0 mouse:size-8" aria-hidden />
        )}
        <span className="flex min-w-0 flex-1 basis-40 flex-col">
          <span className="text-sm font-medium text-ink">{name}</span>
          <span className="text-xs text-ink-muted" data-testid={`rights-status-${key}`}>
            {status}
          </span>
        </span>
        <ModeChoice name={name} mode={mode} disabled={locked} onChoose={choose} />
      </div>

      {showDetails && (
        <div id={panelId} className="flex flex-col gap-1 pt-1 pb-1 pl-12 max-sm:pl-2">
          {scoped && (
            <ScopeChoice
              section={key}
              all={grantAllows(value.grants, key, SCOPE_ACTION)}
              disabled={locked}
              onChange={(all) =>
                onChange({ ...value, grants: toggleGrant(value.grants, key, SCOPE_ACTION, all) })
              }
            />
          )}
          {(key === "contacts" || key === "cold_calling") && (
            <>
              <ListScope
                kind="tables"
                items={tables}
                selected={value.scope.contactTables}
                disabled={locked}
                onChange={(next) => onChange({ ...value, scope: { ...value.scope, contactTables: next } })}
              />
              <ListScope
                kind="moves"
                items={tables}
                selected={value.scope.moveTables}
                disabled={locked}
                onChange={(next) => onChange({ ...value, scope: { ...value.scope, moveTables: next } })}
              />
              <OwnContactsChoice
                own={value.scope.ownContacts}
                disabled={locked}
                onChange={(own) => onChange({ ...value, scope: { ...value.scope, ownContacts: own } })}
              />
              {value.scope.ownContacts && grantAllows(value.grants, "integrations", "mcp") && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-ink-soft"
                  data-testid="rights-own-mcp"
                >
                  <span className="min-w-0 flex-1 basis-56">{t("ownContacts.mcp")}</span>
                  {!locked && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        onChange({
                          ...value,
                          grants: toggleGrant(value.grants, "integrations", "mcp", false),
                        })
                      }
                    >
                      {t("ownContacts.mcpOff")}
                    </Button>
                  )}
                </div>
              )}
              <p className="text-xs text-ink-muted">{t("listScope.shared")}</p>
            </>
          )}
          {key === "pipeline" && (
            <ListScope
              kind="stages"
              items={stages}
              selected={value.scope.stages}
              disabled={locked}
              onChange={(next) => onChange({ ...value, scope: { ...value.scope, stages: next } })}
            />
          )}
          {switches.map((action) => {
            const label = t(`actions.${key}.${action}`);
            return (
              <label
                key={action}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-ink-soft mouse:min-h-9"
              >
                <span>{label}</span>
                <Switch
                  aria-label={t("actionOf", { section: name, action: label })}
                  checked={grantAllows(value.grants, key, action)}
                  disabled={locked}
                  onCheckedChange={(on) =>
                    onChange({ ...value, grants: toggleGrant(value.grants, key, action, on) })
                  }
                />
              </label>
            );
          })}
        </div>
      )}
    </li>
  );
}

/** Off · All · Selected for one section. */
function ModeChoice({
  name,
  mode,
  disabled,
  onChoose,
}: {
  name: string;
  mode: SectionMode;
  disabled: boolean;
  onChoose: (mode: SectionMode) => void;
}) {
  const t = useTranslations("workers.permissions.mode");
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="ml-auto flex shrink-0 rounded-full border border-line p-0.5"
    >
      {(["off", "all", "selected"] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={mode === option}
          data-testid={`rights-mode-${option}`}
          disabled={disabled}
          onClick={() => onChoose(option)}
          className={cn(
            "min-h-11 cursor-pointer rounded-full px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default mouse:min-h-8",
            mode === option
              ? option === "off"
                ? "bg-surface-hover text-ink"
                : "bg-violet/20 text-ink"
              : "text-ink-soft hover:text-ink",
          )}
        >
          {t(option)}
        </button>
      ))}
    </div>
  );
}

/** "All / only their own" (Company: the whole company / their branch). */
function ScopeChoice({
  section,
  all,
  disabled,
  onChange,
}: {
  section: GrantSection;
  all: boolean;
  disabled: boolean;
  onChange: (all: boolean) => void;
}) {
  const t = useTranslations("workers.permissions.scope");
  const kind = section === "company" ? "company" : "records";
  return (
    <ChoiceRow label={t(`${kind}.label`)}>
      <Pills
        label={t(`${kind}.label`)}
        options={[
          { key: "all", text: t(`${kind}.all`), on: all },
          { key: "own", text: t(`${kind}.own`), on: !all },
        ]}
        disabled={disabled}
        onPick={(key) => (key === "all") !== all && onChange(key === "all")}
      />
    </ChoiceRow>
  );
}

/**
 * "Which contacts they see" (36.1): all their tables allow (as before), or
 * only their own: owned, given to them, or on a deal they are on.
 */
function OwnContactsChoice({
  own,
  disabled,
  onChange,
}: {
  own: boolean;
  disabled: boolean;
  onChange: (own: boolean) => void;
}) {
  const t = useTranslations("workers.permissions.ownContacts");
  return (
    <div className="flex flex-col gap-0.5" data-testid="rights-own-contacts">
      <ChoiceRow label={t("label")}>
        <Pills
          label={t("label")}
          options={[
            { key: "all", text: t("all"), on: !own },
            { key: "own", text: t("own"), on: own },
          ]}
          disabled={disabled}
          onPick={(key) => (key === "own") !== own && onChange(key === "own")}
        />
      </ChoiceRow>
      {own && <p className="pb-1 text-xs text-ink-muted">{t("ownHint")}</p>}
    </div>
  );
}

/**
 * Which tables (or stages) the worker sees or may move into: all of them, or
 * the ones ticked. Picking "Selected" starts with every one ticked, so nothing
 * disappears until the owner unticks it.
 */
function ListScope({
  kind,
  items,
  selected,
  disabled,
  onChange,
}: {
  kind: "tables" | "moves" | "stages";
  items: readonly Named[];
  selected: DataScope["contactTables"];
  disabled: boolean;
  onChange: (next: string[] | null) => void;
}) {
  const t = useTranslations("workers.permissions.listScope");
  const some = selected !== null;
  const chosen = new Set(selected ?? []);
  return (
    <div className="flex flex-col gap-1" data-testid={`rights-list-${kind}`}>
      <ChoiceRow label={t(`${kind}.label`)}>
        <Pills
          label={t(`${kind}.label`)}
          options={[
            { key: "all", text: t(`${kind}.all`), on: !some },
            { key: "some", text: t(`${kind}.some`), on: some },
          ]}
          disabled={disabled}
          onPick={(key) => {
            if (key === "all" && some) onChange(null);
            if (key === "some" && !some) onChange(items.map((item) => item.id));
          }}
        />
      </ChoiceRow>
      {some && (
        <ul className="flex flex-col gap-0.5 pb-1">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-soft mouse:min-h-8">
                <Checkbox
                  checked={chosen.has(item.id)}
                  disabled={disabled}
                  aria-label={t(`${kind}.item`, { name: item.name })}
                  onCheckedChange={(on) => {
                    const next = new Set(chosen);
                    if (on) next.add(item.id);
                    else next.delete(item.id);
                    onChange(items.filter((entry) => next.has(entry.id)).map((entry) => entry.id));
                  }}
                />
                <span className="min-w-0 break-words">{item.name}</span>
              </label>
            </li>
          ))}
          {chosen.size === 0 && (
            <li className="text-xs text-pink">{t(`${kind}.none`)}</li>
          )}
        </ul>
      )}
    </div>
  );
}

function ChoiceRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Pills({
  label,
  options,
  disabled,
  onPick,
}: {
  label: string;
  options: { key: string; text: string; on: boolean }[];
  disabled: boolean;
  onPick: (key: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit rounded-full border border-line p-0.5">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={option.on}
          disabled={disabled}
          onClick={() => !option.on && onPick(option.key)}
          className={cn(
            "min-h-11 cursor-pointer rounded-full px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default mouse:min-h-8",
            option.on ? "bg-violet/20 text-ink" : "text-ink-soft hover:text-ink",
          )}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}
