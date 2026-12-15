"use client";

import { useId, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileUpIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSession, useUserSettings } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { useAssignees } from "@/features/crm-tasks/queries";
import { useAssigneeName } from "@/features/crm-tasks/use-assignee-name";
import { useFreshOnOpen } from "@/features/milestones/use-fresh-on-open";
import { formatNumber } from "@/lib/format";
import { clientOps } from "@/lib/ops-client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { contactKeys } from "../queries";
import type { ContactTable } from "../types";
import {
  guessMapping,
  hasName,
  IMPORT_FIELDS,
  MAX_FILE_BYTES,
  planImport,
  readContactsFile,
  UnreadableContactsFile,
  type ImportField,
} from "./import-file";
import { importContacts, PEOPLE_LIMIT, type ImportResult } from "./ops";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The tables the account sees (a worker imports into one of them). */
  tables: ContactTable[];
  /** "Show them": the table the contacts went into. */
  onShowTable: (tableId: string) => void;
};

/**
 * Importing contacts from Excel or CSV (36.1): the file is read in the
 * browser, its columns matched to the fields of a contact (by the headers,
 * changeable), then contacts_import() takes them 500 at a time with the
 * duplicate check. The owner of the company also chooses the owner of the
 * whole file and who it goes to.
 */
export function ImportContactsDialog(props: Props) {
  const t = useTranslations("contacts.import");
  const generation = useFreshOnOpen(props.open);
  return (
    <ResponsiveDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("title")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,640px)]"
    >
      <ImportBody key={generation} {...props} />
    </ResponsiveDialog>
  );
}

type Loaded = {
  fileName: string;
  format: "csv" | "xlsx";
  grid: string[][];
  hasHeader: boolean;
  mapping: (ImportField | null)[];
};

const SKIP = "skip";

function ImportBody({ onOpenChange, tables, onShowTable }: Props) {
  const t = useTranslations("contacts.import");
  const settings = useFormatSettings();
  const country = useUserSettings().country_code;
  const { user } = useSession();
  const workspace = useWorkspace();
  const queryClient = useQueryClient();
  const assignees = useAssignees();
  const nameOf = useAssigneeName();
  const inputId = useId();
  const isOwner = workspace.role === "owner";
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string>(
    () => tables.find((table) => table.system_key === "unreached")?.id ?? tables[0]?.id ?? "",
  );
  const [ownerId, setOwnerId] = useState<string>(user.id);
  const [people, setPeople] = useState<string[]>([]);
  const [showPeople, setShowPeople] = useState(false);
  const [running, setRunning] = useState<{ done: number } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [failed, setFailed] = useState(false);
  const show = (value: number) => formatNumber(value, {}, settings);

  const plan = useMemo(
    () => (loaded ? planImport(loaded.grid, loaded.mapping, loaded.hasHeader, country) : null),
    [loaded, country],
  );
  const named = plan ? plan.rows.filter(hasName).length : 0;

  async function pick(file: File | undefined) {
    setProblem(null);
    setLoaded(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setProblem(t("problems.tooBig"));
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { format, grid } = readContactsFile(file.name, bytes);
      const guess = guessMapping(grid);
      setLoaded({ fileName: file.name, format, grid, ...guess });
    } catch (error) {
      const code = error instanceof UnreadableContactsFile ? error.code : "unreadable";
      setProblem(t(`problems.${code}`));
    }
  }

  async function run() {
    if (!plan || !loaded) return;
    setFailed(false);
    setRunning({ done: 0 });
    try {
      const total = await importContacts(clientOps(), {
        spaceId: workspace.id,
        rows: plan.rows,
        tableId: tableId || null,
        ownerId: isOwner ? ownerId : null,
        people: isOwner ? people : [],
        format: loaded.format,
        where: "contacts",
        onProgress: (done) => setRunning({ done }),
      });
      setResult(total);
    } catch {
      setFailed(true);
    } finally {
      setRunning(null);
      void queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
    }
  }

  if (result) {
    return (
      <div className="flex flex-col gap-4" data-testid="contact-import-result">
        <FormAlert tone="success">
          {t("result.created", { count: result.created, shown: show(result.created) })}
        </FormAlert>
        <ul className="flex flex-col gap-1 text-sm text-ink-soft">
          <li>{t("result.duplicates", { shown: show(result.duplicates) })}</li>
          <li>{t("result.failed", { shown: show(result.failed) })}</li>
        </ul>
        {result.errors.length > 0 && (
          <p className="text-xs text-ink-muted">
            {t("result.rows", {
              rows: result.errors
                .slice(0, 12)
                .map((error) => error.row + (loaded?.hasHeader ? 1 : 0))
                .join(", "),
            })}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("closeButton")}
          </Button>
          {tableId && result.created > 0 && (
            <Button
              onClick={() => {
                onShowTable(tableId);
                onOpenChange(false);
              }}
            >
              {t("result.show")}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const fieldItems = [
    { value: SKIP, label: t("fields.skip") },
    ...IMPORT_FIELDS.map((field) => ({ value: field, label: t(`fields.${field}`) })),
  ];
  const width = loaded ? Math.max(0, ...loaded.grid.slice(0, 50).map((row) => row.length)) : 0;
  const sample = loaded ? loaded.grid.slice(loaded.hasHeader ? 1 : 0, (loaded.hasHeader ? 1 : 0) + 2) : [];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">{t("description")}</p>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={inputId}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong px-4 text-sm text-ink hover:bg-surface-hover"
        >
          <FileUpIcon aria-hidden className="size-4" />
          {loaded ? loaded.fileName : t("choose")}
        </label>
        <input
          id={inputId}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          data-testid="contact-import-file"
          onChange={(event) => void pick(event.target.files?.[0])}
        />
        <p className="text-xs text-ink-muted">{t("hint")}</p>
      </div>
      {problem && <FormAlert>{problem}</FormAlert>}

      {loaded && plan && (
        <>
          <div className="flex flex-col gap-2">
            <h3 className="micro-label">{t("columns")}</h3>
            <ul className="flex max-h-[32dvh] flex-col gap-1.5 overflow-y-auto">
              {Array.from({ length: width }, (_, index) => {
                const header = loaded.hasHeader ? loaded.grid[0]?.[index] : "";
                const label = header || t("column", { n: index + 1 });
                const examples = sample.map((row) => row[index]).filter(Boolean).join(" · ");
                return (
                  <li key={index} className="flex flex-wrap items-center gap-2">
                    <span className="flex min-w-0 flex-1 basis-40 flex-col">
                      <span className="truncate text-sm text-ink">{label}</span>
                      {examples && <span className="truncate text-xs text-ink-muted">{examples}</span>}
                    </span>
                    <Select
                      value={loaded.mapping[index] ?? SKIP}
                      items={fieldItems}
                      onValueChange={(next) => {
                        const field = next === SKIP ? null : (next as ImportField);
                        const mapping = loaded.mapping.map((current, other) =>
                          other === index ? field : current === field ? null : current,
                        );
                        while (mapping.length <= index) mapping.push(null);
                        mapping[index] = field;
                        setLoaded({ ...loaded, mapping });
                      }}
                    >
                      <SelectTrigger aria-label={t("fieldOf", { column: label })} className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fieldItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </li>
                );
              })}
            </ul>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-soft mouse:min-h-9">
              <Checkbox
                checked={loaded.hasHeader}
                onCheckedChange={(on) => setLoaded({ ...loaded, hasHeader: on })}
              />
              {t("hasHeader")}
            </label>
          </div>

          {tables.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
              <span>{t("table")}</span>
              <Select
                value={tableId}
                items={tables.map((table) => ({ value: table.id, label: table.name }))}
                onValueChange={(next) => typeof next === "string" && setTableId(next)}
              >
                <SelectTrigger aria-label={t("table")} className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((table) => (
                    <SelectItem key={table.id} value={table.id}>
                      {table.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {isOwner && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
                <span>{t("owner")}</span>
                <Select
                  value={ownerId}
                  items={(assignees.data ?? []).map((person) => ({
                    value: person.userId,
                    label: nameOf(person.userId),
                  }))}
                  onValueChange={(next) => typeof next === "string" && setOwnerId(next)}
                >
                  <SelectTrigger aria-label={t("owner")} className="w-56" data-testid="contact-import-owner">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(assignees.data ?? []).map((person) => (
                      <SelectItem key={person.userId} value={person.userId}>
                        {nameOf(person.userId)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {showPeople ? (
                <fieldset className="flex flex-col gap-1">
                  <legend className="mb-1 text-sm text-ink-soft">{t("assignTo")}</legend>
                  {(assignees.data ?? []).map((person) => (
                    <label
                      key={person.userId}
                      className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-soft mouse:min-h-8"
                    >
                      <Checkbox
                        checked={people.includes(person.userId)}
                        onCheckedChange={(on) =>
                          setPeople((current) =>
                            on
                              ? [...current, person.userId].slice(0, PEOPLE_LIMIT)
                              : current.filter((id) => id !== person.userId),
                          )
                        }
                      />
                      {nameOf(person.userId)}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowPeople(true)}>
                  {t("assignToOpen")}
                </Button>
              )}
            </div>
          )}

          <p className="text-sm text-ink" data-testid="contact-import-summary">
            {t("summary", { count: named, shown: show(named) })}
            {plan.rows.length - named > 0 &&
              ` ${t("noName", { shown: show(plan.rows.length - named) })}`}
            {plan.badPhones > 0 && ` ${t("badPhones", { shown: show(plan.badPhones) })}`}
            {plan.cut > 0 && ` ${t("cut", { shown: show(plan.cut) })}`}
          </p>
        </>
      )}

      {failed && <FormAlert>{t("failed")}</FormAlert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
        <Button
          disabled={!plan || named === 0 || running !== null}
          data-testid="contact-import-run"
          onClick={() => void run()}
        >
          {running
            ? t("running", { done: show(running.done), total: show(plan?.rows.length ?? 0) })
            : t("run", { count: named, shown: show(named) })}
        </Button>
      </div>
    </div>
  );
}
