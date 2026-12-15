"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon, MailIcon, PhoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar, avatarToneFor } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { formatCalendarDate, formatDate, formatDateTime } from "@/lib/format";
import { useUserSettings } from "@/features/account/queries";
import { cn } from "@/lib/utils";
import { DemoBadge } from "@/features/tutorial/demo-badge";
import { formatPhone, telHref } from "@/lib/phone";
import { WebEmailBadge } from "./emails/ui";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useColumnLabel } from "./column-label";
import { fieldOptions } from "./field-logic";
import { fieldIdOf, type ColumnDef, type ListSort } from "./list-view";
import {
  contactName,
  contactPerson,
  tableTone,
  type ContactField,
  type ContactListItem,
  type ContactTable,
} from "./types";

/** Picking rows for "Assign…" (36.1, the owner of the company). */
export type RowSelect = {
  isSelected: (id: string) => boolean;
  /** `shift`: everything between the last click and this row. */
  onToggle: (id: string, shift: boolean) => void;
  header: boolean | "mixed";
  onToggleShown: () => void;
};

type Props = {
  contacts: ContactListItem[];
  /** The columns shown, in order (36.2); without them the usual five. */
  columns?: ColumnDef[];
  sort?: ListSort | null;
  /** A click on a header: ascending, descending, none. */
  onSort?: (col: string) => void;
  select?: RowSelect;
  tables: Map<string, ContactTable>;
  /** Extra column for the Clients table: won deals of each contact. */
  renderExtra?: (contact: ContactListItem) => ReactNode;
  extraLabel?: string;
};

function TablePill({ table }: { table: ContactTable | undefined }) {
  if (!table) return null;
  return (
    <StatusPill tone={tableTone(table.color)} dot className="max-w-full">
      <span className="truncate">{table.name}</span>
    </StatusPill>
  );
}

function LastContact({ value }: { value: string | null }) {
  const t = useTranslations("contacts.list");
  const settings = useFormatSettings();
  return value ? (
    <span>{formatDate(new Date(value), settings)}</span>
  ) : (
    <span className="text-ink-muted">{t("never")}</span>
  );
}

/** A table on larger screens, cards on phones. Both are rendered; CSS picks one. */
export function ContactList(props: Props) {
  return (
    <>
      <div className="hidden md:block">
        <ContactTableView {...props} />
      </div>
      <ul data-stagger="" className="flex flex-col gap-2 md:hidden">
        {props.contacts.map((contact) => (
          <ContactCard key={contact.id} contact={contact} {...props} />
        ))}
      </ul>
    </>
  );
}

function RowBox({ select, id, name }: { select: RowSelect; id: string; name: string }) {
  const t = useTranslations("contacts.assign");
  return (
    <Checkbox
      checked={select.isSelected(id)}
      aria-label={t("selectRow", { name })}
      data-testid="contact-select"
      // The click carries Shift; the change itself is decided there.
      onCheckedChange={() => {}}
      onClick={(event) => {
        event.stopPropagation();
        select.onToggle(id, event.shiftKey);
      }}
    />
  );
}

const DEFAULT_COLUMNS: ColumnDef[] = [
  { key: "name", kind: "text" },
  { key: "phone", kind: "text" },
  { key: "email", kind: "text" },
  { key: "table", kind: "table" },
  { key: "lastContact", kind: "date" },
];

function SortHeader({
  def,
  label,
  sort,
  onSort,
}: {
  def: ColumnDef;
  label: string;
  sort: ListSort | null | undefined;
  onSort: ((col: string) => void) | undefined;
}) {
  const t = useTranslations("contacts.view");
  const active = sort?.col === def.key ? sort.dir : null;
  if (!onSort) return <>{label}</>;
  const Icon = active === "asc" ? ArrowUpIcon : active === "desc" ? ArrowDownIcon : ChevronsUpDownIcon;
  return (
    <button
      type="button"
      data-testid={`contact-sort-${def.key}`}
      aria-label={t("sortBy", { column: label })}
      onClick={() => onSort(def.key)}
      className={cn(
        "-mx-2 inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 font-medium outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40",
        active ? "text-ink" : "text-ink-muted",
      )}
    >
      <span className="truncate">{label}</span>
      <Icon aria-hidden className={cn("size-3.5 shrink-0", !active && "opacity-50")} />
    </button>
  );
}

/** What a contact answered in a field of its table, as text. */
export function answerText(
  field: ContactField,
  value: unknown,
  yes: string,
  no: string,
  settings: Parameters<typeof formatDate>[1],
): string {
  if (value === undefined || value === null || value === "") return "";
  if (field.type === "boolean") return value ? yes : no;
  const text = String(value);
  if (field.type === "date") return formatCalendarDate(text, settings);
  if (field.type === "datetime") return formatDateTime(new Date(text), settings);
  if (field.type === "select") {
    return fieldOptions(field.options).find((option) => option.key === text)?.label ?? text;
  }
  return text;
}

function ExtraCell({ contact, def }: { contact: ContactListItem; def: ColumnDef }) {
  const t = useTranslations("contacts.view");
  const settings = useFormatSettings();
  if (def.key === "city") return <span className="truncate">{contact.city}</span>;
  if (def.key === "created") return <span>{formatDate(new Date(contact.created_at), settings)}</span>;
  if (def.key === "owner") return <span className="truncate">{contact.owner_name}</span>;
  if (def.field && fieldIdOf(def.key)) {
    const answers = (contact.answers ?? {}) as Record<string, unknown>;
    return (
      <span className="line-clamp-2">
        {answerText(def.field, answers[def.field.id], t("yes"), t("no"), settings)}
      </span>
    );
  }
  return null;
}

function ContactTableView({
  contacts,
  tables,
  renderExtra,
  extraLabel,
  select,
  columns = DEFAULT_COLUMNS,
  sort,
  onSort,
}: Props) {
  const t = useTranslations("contacts.list");
  const country = useUserSettings().country_code;
  const router = useRouter();
  const labelOf = useColumnLabel(extraLabel);
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-ink-muted">
          <tr>
            {select && (
              <th scope="col" className="w-12 py-3 pl-4">
                <Checkbox
                  checked={select.header === true}
                  indeterminate={select.header === "mixed"}
                  aria-label={t("selectShown")}
                  data-testid="contact-select-shown"
                  onCheckedChange={() => select.onToggleShown()}
                />
              </th>
            )}
            {columns.map((def) => (
              <th
                key={def.key}
                scope="col"
                aria-sort={
                  sort?.col === def.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined
                }
                className={cn(
                  "px-4 py-2 font-medium",
                  def.key === "name" ? "min-w-64 w-[30%]" : "min-w-32",
                )}
              >
                <SortHeader
                  def={def}
                  label={labelOf(def)}
                  sort={sort}
                  onSort={def.key === "table" && renderExtra ? undefined : onSort}
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody data-stagger="">
          {contacts.map((contact) => {
            const name = contactName(contact);
            const person = contactPerson(contact);
            const href = `/app/kontakty/${contact.id}`;
            return (
              <tr
                key={contact.id}
                onClick={(event) => {
                  // Links, buttons and the row's box keep their own action.
                  if ((event.target as HTMLElement).closest("a, button, [role=checkbox]")) return;
                  router.push(href);
                }}
                className="cursor-pointer border-b border-line/60 transition-colors last:border-b-0 hover:bg-surface-hover"
              >
                {select && (
                  <td className="py-3 pl-4">
                    <RowBox select={select} id={contact.id} name={name} />
                  </td>
                )}
                {columns.map((def) => {
                  switch (def.key) {
                    case "name":
                      return (
                        <td key={def.key} className="max-w-0 px-4 py-3">
                          <Link
                            href={href}
                            data-tutorial="contact-row"
                            className="flex min-w-0 items-center gap-3 outline-none focus-visible:underline"
                          >
                            <Avatar
                              name={name}
                              shape="square"
                              tone={avatarToneFor(contact.id)}
                              className="size-8 text-xs"
                            />
                            <span className="flex min-w-0 flex-col">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-medium text-ink">{name}</span>
                                <DemoBadge show={contact.is_demo} />
                              </span>
                              {(person || contact.city) && (
                                <span className="truncate text-xs text-ink-muted">
                                  {[person, contact.city].filter(Boolean).join(" · ")}
                                </span>
                              )}
                            </span>
                          </Link>
                        </td>
                      );
                    case "phone":
                      return (
                        <td key={def.key} className="truncate px-4 py-3 text-ink-soft">
                          {contact.phone && (
                            <a
                              href={telHref(contact.phone, country)}
                              className="hover:text-ink hover:underline"
                            >
                              {formatPhone(contact.phone, country)}
                            </a>
                          )}
                        </td>
                      );
                    case "email":
                      return (
                        <td key={def.key} className="max-w-64 px-4 py-3 text-ink-soft">
                          {contact.email && (
                            <span className="flex min-w-0 items-center gap-1.5">
                              <a
                                href={`mailto:${contact.email}`}
                                className="min-w-0 truncate hover:text-ink hover:underline"
                              >
                                {contact.email}
                              </a>
                              <WebEmailBadge source={contact.email_source} />
                            </span>
                          )}
                        </td>
                      );
                    case "table":
                      return (
                        <td key={def.key} className="px-4 py-3">
                          {renderExtra ? (
                            renderExtra(contact)
                          ) : (
                            <TablePill
                              table={contact.table_id ? tables.get(contact.table_id) : undefined}
                            />
                          )}
                        </td>
                      );
                    case "lastContact":
                      return (
                        <td key={def.key} className="px-4 py-3 text-ink-soft">
                          <LastContact value={contact.last_contact_at} />
                        </td>
                      );
                    default:
                      return (
                        <td key={def.key} className="max-w-56 px-4 py-3 text-ink-soft">
                          <ExtraCell contact={contact} def={def} />
                        </td>
                      );
                  }
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ContactCard({ contact, tables, renderExtra, select }: Props & { contact: ContactListItem }) {
  const t = useTranslations("contacts.list");
  const country = useUserSettings().country_code;
  const name = contactName(contact);
  const person = contactPerson(contact);
  return (
    <li className="relative flex items-center gap-3 rounded-card border border-line bg-surface p-4">
      {select && (
        // Above the card link so it stays tappable.
        <span className="relative z-10 flex">
          <RowBox select={select} id={contact.id} name={name} />
        </span>
      )}
      <Avatar name={name} shape="square" tone={avatarToneFor(contact.id)} className="size-10" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link
          href={`/app/kontakty/${contact.id}`}
          data-tutorial="contact-row"
          className="truncate font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-violet/40"
        >
          {name}
        </Link>
        {person && <span className="truncate text-xs text-ink-muted">{person}</span>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-soft">
          {renderExtra ? (
            renderExtra(contact)
          ) : (
            <TablePill table={contact.table_id ? tables.get(contact.table_id) : undefined} />
          )}
          <DemoBadge show={contact.is_demo} />
          {contact.email && <WebEmailBadge source={contact.email_source} />}
          <span>
            {t("lastContactShort")} <LastContact value={contact.last_contact_at} />
          </span>
        </div>
      </div>
      {/* Above the card link so they stay tappable. */}
      <div className="relative flex shrink-0 gap-1">
        {contact.phone && (
          <a
            href={telHref(contact.phone, country)}
            aria-label={t("callName", { name })}
            className="grid size-11 place-items-center rounded-full border border-line text-teal outline-none focus-visible:ring-3 focus-visible:ring-teal/40"
          >
            <PhoneIcon aria-hidden className="size-4" />
          </a>
        )}
        {contact.email && (
          <a
            href={`mailto:${contact.email}`}
            aria-label={t("emailName", { name })}
            className="grid size-11 place-items-center rounded-full border border-line text-violet outline-none focus-visible:ring-3 focus-visible:ring-violet/40"
          >
            <MailIcon aria-hidden className="size-4" />
          </a>
        )}
      </div>
    </li>
  );
}
