"use client";

import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowLeftIcon,
  CopyIcon,
  DownloadIcon,
  FolderInputIcon,
  SearchIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CurrencyPicker } from "@/components/ui/currency-picker";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MoreMenu, MoreMenuItem } from "@/components/ui/more-menu";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useUserSettings } from "@/features/account/queries";
import { useCan } from "@/features/account/workspace-queries";
import { SortableList } from "@/features/contacts/sortable-list";
import { decimalMarkOf } from "@/features/finance/plan/amount-input";
import { gridToXlsx } from "@/features/finance/plan/xlsx";
import { UnreadableContactsFile } from "@/features/contacts/assign/import-file";
import { track } from "@/lib/analytics/client";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { PriceCell, type CellMove } from "./price-cell";
import {
  COLUMN_KEYS,
  copyName,
  draftOf,
  itemsToCsv,
  itemsToGrid,
  matchesItem,
  normalizeUnit,
  parsePasted,
  priceDecimals,
  readNumber,
  readPriceFile,
  readRows,
  roundPrice,
  visibleColumns,
  type ColumnKey,
  type ImportedFile,
} from "./logic";
import {
  useAddItems,
  useArchiveItems,
  useDeleteItems,
  useDeletePriceList,
  useMoveItems,
  usePatchItem,
  usePatchPriceList,
  usePriceItems,
  useReorderItems,
  useShowVat,
} from "./queries";
import { itemDraftSchema } from "./schemas";
import type { ItemVia } from "./ops";
import { LIMITS, STANDARD_UNITS, type ItemDraft, type PriceItem, type PriceList } from "./types";

type Props = {
  list: PriceList;
  lists: readonly PriceList[];
  onBack: () => void;
};

const WIDTHS: Record<ColumnKey, string> = {
  code: "7rem",
  name: "minmax(12rem, 2fr)",
  description: "minmax(10rem, 2fr)",
  unit: "5.5rem",
  price: "8rem",
  vat: "5rem",
};

type Notice = { tone: "info" | "error"; text: string } | null;

function fileSafe(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "price-list";
}

/** The table of one price list: type straight into the cells, paste from a spreadsheet, drag to reorder. */
export function PriceListEditor({ list, lists, onBack }: Props) {
  const t = useTranslations("priceLists");
  const settings = useFormatSettings();
  const user = useUserSettings();
  const decimal = decimalMarkOf(settings.numberLocale);
  const canEdit = useCan("price_lists", "update");
  const itemsQuery = usePriceItems(list.id);
  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);
  const showVat = useShowVat(itemsQuery.data);
  const columns = visibleColumns(showVat);

  const patchList = usePatchPriceList();
  const deleteList = useDeletePriceList();
  const addItems = useAddItems();
  const patchItem = usePatchItem(list.id);
  const archive = useArchiveItems(list.id);
  const remove = useDeleteItems(list.id);
  const reorder = useReorderItems(list.id);
  const moveItems = useMoveItems(list.id);

  const [term, setTerm] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [draft, setDraft] = useState<Partial<Record<ColumnKey, string>>>({});
  const [moving, setMoving] = useState<PriceItem | null>(null);
  const [removing, setRemoving] = useState<PriceItem | null>(null);
  const [deletingList, setDeletingList] = useState(false);
  const [imported, setImported] = useState<(ImportedFile & { name: string }) | null>(null);
  const [name, setName] = useState(list.name);
  const [note, setNote] = useState(list.note ?? "");
  const gridRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const creating = useRef(false);
  const draftRef = useRef<Partial<Record<ColumnKey, string>>>({});

  const active = items.filter((item) => item.archived_at === null);
  const archivedCount = items.length - active.length;
  const visible = items.filter(
    (item) => (showArchived || item.archived_at === null) && matchesItem(item, term),
  );
  const columnLabel = (key: ColumnKey) => t(`columns.${key}`);
  const template = ["2rem", ...columns.map((key) => WIDTHS[key]), "2.75rem"].join(" ");

  function fail() {
    setNotice({ tone: "error", text: t("errors.saveFailed") });
  }

  // --- moving around the grid like a spreadsheet ------------------------------

  function focusCell(key: string) {
    gridRef.current?.querySelector<HTMLInputElement>(`[data-cell="${key}"]`)?.focus();
  }

  function walk(rowId: string, column: ColumnKey, move: CellMove) {
    if (rowId === "new") {
      // Enter in the blank row saves it and starts the next one at the name.
      if (move === "enter") {
        finishNew();
        setTimeout(() => focusCell("new:name"), 0);
      } else if (move === "up" && visible.length) {
        focusCell(`${visible[visible.length - 1]!.id}:${column}`);
      }
      return;
    }
    const ids = visible.map((item) => item.id);
    const index = ids.indexOf(rowId);
    if (move === "up") {
      if (index > 0) focusCell(`${ids[index - 1]}:${column}`);
    } else if (index + 1 < ids.length) focusCell(`${ids[index + 1]}:${column}`);
    else if (canEdit) focusCell(`new:${column}`);
  }

  // --- saving cells -----------------------------------------------------------

  function parsed(column: ColumnKey, text: string): Partial<ItemDraft> | null {
    const clean = text.trim();
    switch (column) {
      case "code":
        return { code: clean.slice(0, LIMITS.code) || null };
      case "name":
        return clean ? { name: clean.slice(0, LIMITS.itemName) } : null;
      case "description":
        return { description: clean.slice(0, LIMITS.description) || null };
      case "unit":
        return { unit: normalizeUnit(clean) };
      case "price": {
        if (!clean) return { unit_price: 0 };
        const value = readNumber(clean, decimal);
        return value === null || value < 0 || value > LIMITS.price
          ? null
          : { unit_price: roundPrice(value) };
      }
      case "vat": {
        if (!clean) return { vat_rate: null };
        const value = readNumber(clean, decimal);
        return value === null || value < 0 || value > LIMITS.vatRate
          ? null
          : { vat_rate: Math.round(value * 100) / 100 };
      }
    }
  }

  function commitItem(item: PriceItem, column: ColumnKey, text: string): boolean {
    const patch = parsed(column, text);
    if (!patch) return false;
    const changed = (Object.keys(patch) as (keyof ItemDraft)[]).some(
      (key) => (patch[key] ?? null) !== (item[key] ?? null),
    );
    if (changed) {
      patchItem.mutate({ id: item.id, patch }, { onError: fail });
      setNotice(null);
    }
    return true;
  }

  function create(drafts: readonly ItemDraft[], via: ItemVia) {
    if (!drafts.length) return;
    if (items.length + drafts.length > LIMITS.perList) {
      setNotice({ tone: "error", text: t("errors.listFull", { max: LIMITS.perList }) });
      return;
    }
    addItems.mutate(
      { listId: list.id, items: drafts, existing: items, via },
      {
        onSuccess: () => {
          if (via === "paste" || via === "import") {
            setNotice({ tone: "info", text: t("notices.added", { count: drafts.length }) });
          }
        },
        onError: fail,
      },
    );
  }

  /** A cell of the blank row: kept as typed until the row is finished (Enter or leaving it). */
  function commitNew(column: ColumnKey, text: string): boolean {
    if (!parsed(column, text) && !(column === "name" && !text.trim())) return false;
    draftRef.current = { ...draftRef.current, [column]: text };
    setDraft(draftRef.current);
    return true;
  }

  function finishNew() {
    const typed = draftRef.current;
    if (!typed.name?.trim() || creating.current) return;
    const values: Record<string, unknown> = {};
    for (const key of COLUMN_KEYS) {
      const text = typed[key];
      if (text !== undefined) Object.assign(values, parsed(key, text) ?? {});
    }
    const result = itemDraftSchema.safeParse(values);
    if (!result.success) return;
    creating.current = true;
    draftRef.current = {};
    setDraft({});
    addItems.mutate(
      { listId: list.id, items: [result.data], existing: items, via: "row" },
      {
        onError: () => {
          draftRef.current = typed;
          setDraft(typed);
          fail();
        },
        onSettled: () => {
          creating.current = false;
        },
      },
    );
  }

  function pasted(text: string): boolean {
    if (!canEdit) return false;
    const read = readRows(parsePasted(text), { decimal, vat: showVat });
    if (!read.items.length) {
      setNotice({ tone: "error", text: t("notices.nothingToPaste") });
      return true;
    }
    create(read.items, "paste");
    if (read.truncated) {
      setNotice({ tone: "info", text: t("notices.truncated", { max: LIMITS.perBatch }) });
    }
    return true;
  }

  // --- the list itself --------------------------------------------------------

  function commitName() {
    const next = name.trim();
    if (!next) return setName(list.name);
    if (next !== list.name) {
      patchList.mutate({ id: list.id, patch: { name: next }, what: "name" }, { onError: fail });
    }
  }

  function commitNote() {
    const next = note.trim();
    if (next !== (list.note ?? "")) {
      patchList.mutate(
        { id: list.id, patch: { note: next || null }, what: "note" },
        { onError: fail },
      );
    }
  }

  function exportAs(format: "csv" | "xlsx") {
    const grid = itemsToGrid(active, {
      vat: showVat,
      currency: list.currency,
      texts: {
        code: t("columns.code"),
        name: t("columns.name"),
        description: t("columns.description"),
        unit: t("columns.unit"),
        price: t("columns.price"),
        vat: t("columns.vat"),
      },
    });
    const blob =
      format === "csv"
        ? new Blob([itemsToCsv(grid)], { type: "text/csv;charset=utf-8" })
        : new Blob([gridToXlsx(grid, list.name) as BlobPart], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileSafe(list.name)}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
    track("price_list_exported", { format, items: active.length });
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const read = readPriceFile(file.name, new Uint8Array(await file.arrayBuffer()), {
        decimal,
        vat: showVat,
      });
      if (!read.items.length) {
        setNotice({ tone: "error", text: t("import.errors.empty") });
        return;
      }
      setImported({ ...read, name: file.name });
    } catch (error) {
      const code = error instanceof UnreadableContactsFile ? error.code : "unreadable";
      setNotice({ tone: "error", text: t(`import.errors.${code}`) });
    }
  }

  function duplicate(item: PriceItem) {
    create([{ ...draftOf(item), name: copyName(item.name, t("copySuffix")) }], "duplicate");
  }

  const rowCells = (item: PriceItem, handle: ReactNode) => {
    const archived = item.archived_at !== null;
    const cell = (column: ColumnKey) => {
      const base = {
        cellKey: `${item.id}:${column}`,
        disabled: !canEdit || archived,
        onMove: (move: CellMove) => walk(item.id, column, move),
        onPasteText: pasted,
        onCommit: (text: string) => commitItem(item, column, text),
        label: `${columnLabel(column)}: ${item.name}`,
      };
      switch (column) {
        case "code":
          return <PriceCell {...base} value={item.code ?? ""} maxLength={LIMITS.code} />;
        case "name":
          return <PriceCell {...base} value={item.name} maxLength={LIMITS.itemName} />;
        case "description":
          return (
            <PriceCell {...base} value={item.description ?? ""} maxLength={LIMITS.description} />
          );
        case "unit":
          return <PriceCell {...base} value={item.unit} list="price-units" maxLength={LIMITS.unit} />;
        case "price":
          return (
            <PriceCell
              {...base}
              align="right"
              inputMode="decimal"
              value={formatNumber(
                item.unit_price,
                { decimals: priceDecimals(item.unit_price, list.currency), grouping: false },
                settings,
              )}
            />
          );
        case "vat":
          return (
            <PriceCell
              {...base}
              align="right"
              inputMode="decimal"
              value={
                item.vat_rate === null
                  ? ""
                  : formatNumber(item.vat_rate, { decimals: Number.isInteger(item.vat_rate) ? 0 : 2 }, settings)
              }
            />
          );
      }
    };
    return (
      <div
        className={cn(
          "grid items-center gap-1 border-b border-line/60 px-1",
          archived && "opacity-55",
        )}
        style={{ gridTemplateColumns: template }}
      >
        {handle}
        {columns.map((column) => (
          <div key={column}>{cell(column)}</div>
        ))}
        {canEdit ? (
          <MoreMenu label={t("row.more", { name: item.name })} className="size-9 border-transparent">
            {archived ? (
              <>
                <MoreMenuItem
                  label={t("row.restore")}
                  icon={<ArchiveRestoreIcon aria-hidden />}
                  onSelect={() => archive.mutate({ ids: [item.id], archived: false }, { onError: fail })}
                />
                <MoreMenuItem
                  label={t("row.deleteForever")}
                  icon={<Trash2Icon aria-hidden />}
                  onSelect={() => setRemoving(item)}
                />
              </>
            ) : (
              <>
                <MoreMenuItem
                  label={t("row.duplicate")}
                  icon={<CopyIcon aria-hidden />}
                  onSelect={() => duplicate(item)}
                />
                <MoreMenuItem
                  label={t("row.move")}
                  icon={<FolderInputIcon aria-hidden />}
                  disabled={lists.filter((other) => other.id !== list.id && !other.archived_at).length === 0}
                  onSelect={() => setMoving(item)}
                />
                <MoreMenuItem
                  label={t("row.archive")}
                  icon={<ArchiveIcon aria-hidden />}
                  onSelect={() => archive.mutate({ ids: [item.id], archived: true }, { onError: fail })}
                />
              </>
            )}
          </MoreMenu>
        ) : (
          <span />
        )}
      </div>
    );
  };

  const header = (
    <div
      className="grid items-center gap-1 border-b border-line px-1 text-xs font-medium text-ink-muted"
      style={{ gridTemplateColumns: template }}
    >
      <span />
      {columns.map((column) => (
        <span key={column} className={cn("px-2 py-2", (column === "price" || column === "vat") && "text-right")}>
          {column === "price" ? `${columnLabel(column)} (${list.currency})` : columnLabel(column)}
          {column === "vat" ? " %" : ""}
        </span>
      ))}
      <span />
    </div>
  );

  const newRow = canEdit && (
    <div
      className="grid items-center gap-1 px-1"
      style={{ gridTemplateColumns: template }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) finishNew();
      }}
    >
      <span />
      {columns.map((column) => (
        <div key={column}>
          <PriceCell
            cellKey={`new:${column}`}
            value={draft[column] ?? ""}
            label={`${t("row.new")}: ${columnLabel(column)}`}
            placeholder={column === "name" ? t("row.newPlaceholder") : undefined}
            align={column === "price" || column === "vat" ? "right" : "left"}
            inputMode={column === "price" || column === "vat" ? "decimal" : undefined}
            list={column === "unit" ? "price-units" : undefined}
            onCommit={(text) => commitNew(column, text)}
            onMove={(move) => walk("new", column, move)}
            onPasteText={pasted}
          />
        </div>
      ))}
      <span />
    </div>
  );

  const moveTargets = lists.filter((other) => other.id !== list.id && !other.archived_at);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label={t("back")} title={t("back")}>
          <ArrowLeftIcon aria-hidden />
        </Button>
        <Input
          value={name}
          disabled={!canEdit}
          maxLength={LIMITS.listName}
          aria-label={t("list.name")}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className="min-w-40 flex-1 text-base font-semibold"
        />
        <CurrencyPicker
          id="price-list-currency"
          compact
          ariaLabel={t("list.currency")}
          value={list.currency}
          country={user.country_code}
          disabled={!canEdit}
          onChange={(currency) =>
            patchList.mutate({ id: list.id, patch: { currency }, what: "currency" }, { onError: fail })
          }
        />
        <MoreMenu label={t("list.more")}>
          {canEdit && (
            <MoreMenuItem
              label={t("import.action")}
              icon={<UploadIcon aria-hidden />}
              onSelect={() => fileRef.current?.click()}
            />
          )}
          <MoreMenuItem label={t("export.xlsx")} icon={<DownloadIcon aria-hidden />} onSelect={() => exportAs("xlsx")} />
          <MoreMenuItem label={t("export.csv")} icon={<DownloadIcon aria-hidden />} onSelect={() => exportAs("csv")} />
          {canEdit && (
            <MoreMenuItem
              label={list.archived_at ? t("list.restore") : t("list.archive")}
              icon={list.archived_at ? <ArchiveRestoreIcon aria-hidden /> : <ArchiveIcon aria-hidden />}
              onSelect={() =>
                patchList.mutate(
                  {
                    id: list.id,
                    patch: { archived_at: list.archived_at ? null : new Date().toISOString() },
                    what: list.archived_at ? "restore" : "archive",
                  },
                  { onSuccess: () => !list.archived_at && onBack(), onError: fail },
                )
              }
            />
          )}
          {canEdit && (
            <MoreMenuItem
              label={t("list.delete")}
              icon={<Trash2Icon aria-hidden />}
              onSelect={() => setDeletingList(true)}
            />
          )}
        </MoreMenu>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={onFile}
        />
      </div>

      {(canEdit || list.note) && (
        <Input
          value={note}
          disabled={!canEdit}
          maxLength={LIMITS.note}
          aria-label={t("list.note")}
          placeholder={t("list.notePlaceholder")}
          onChange={(event) => setNote(event.target.value)}
          onBlur={commitNote}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-48 flex-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
          />
          <Input
            type="search"
            value={term}
            aria-label={t("search.label")}
            placeholder={t("search.placeholder")}
            onChange={(event) => setTerm(event.target.value)}
            className="pl-9"
          />
        </div>
        {archivedCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
            <Switch checked={showArchived} onCheckedChange={setShowArchived} aria-label={t("archived.show")} />
            {t("archived.show")} ({archivedCount})
          </label>
        )}
        <span className="text-sm text-ink-muted">{t("list.count", { count: active.length })}</span>
      </div>

      {notice && (
        <FormAlert tone={notice.tone === "error" ? "error" : "success"}>{notice.text}</FormAlert>
      )}
      {list.archived_at && <p className="text-sm text-ink-muted">{t("list.archivedNote")}</p>}

      {itemsQuery.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : itemsQuery.isError ? (
        <FormAlert>{t("errors.loadFailed")}</FormAlert>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-line">
          <div ref={gridRef} className="min-w-[56rem]">
            {header}
            {canEdit && !term ? (
              <SortableList
                items={visible}
                nameOf={(item) => item.name}
                onReorder={(id, overId) => reorder.mutate({ id, overId, items }, { onError: fail })}
                renderItem={rowCells}
                className="gap-0"
              />
            ) : (
              <ul>
                {visible.map((item) => (
                  <li key={item.id}>{rowCells(item, <span />)}</li>
                ))}
              </ul>
            )}
            {visible.length === 0 && term && (
              <p className="px-3 py-6 text-center text-sm text-ink-muted">{t("search.none")}</p>
            )}
            {newRow}
          </div>
          <datalist id="price-units">
            {STANDARD_UNITS.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
        </div>
      )}
      <p className="text-xs text-pretty text-ink-muted">
        {canEdit ? t("hint.edit") : t("hint.readOnly")} {showVat ? t("hint.vat") : t("hint.noVat")}
      </p>

      <ConfirmDialog
        open={deletingList}
        onOpenChange={setDeletingList}
        title={t("list.deleteTitle", { name: list.name })}
        description={t("list.deleteBody", { count: items.length })}
        confirmLabel={t("list.delete")}
        cancelLabel={t("cancel")}
        closeLabel={t("close")}
        pending={deleteList.isPending}
        error={deleteList.isError ? t("errors.saveFailed") : null}
        onConfirm={() =>
          deleteList.mutate(
            { id: list.id, items: items.length },
            { onSuccess: () => { setDeletingList(false); onBack(); } },
          )
        }
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("row.deleteTitle", { name: removing?.name ?? "" })}
        description={t("row.deleteBody")}
        confirmLabel={t("row.deleteForever")}
        cancelLabel={t("cancel")}
        closeLabel={t("close")}
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate([removing.id], { onSuccess: () => setRemoving(null) })}
      />
      <ResponsiveDialog
        open={moving !== null}
        onOpenChange={(open) => !open && setMoving(null)}
        title={t("row.moveTitle", { name: moving?.name ?? "" })}
        closeLabel={t("close")}
      >
        <ul className="flex flex-col gap-2">
          {moveTargets.map((target) => (
            <li key={target.id}>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full justify-between"
                disabled={moveItems.isPending}
                onClick={() =>
                  moving &&
                  moveItems.mutate(
                    { ids: [moving.id], toListId: target.id },
                    { onSuccess: () => setMoving(null), onError: fail },
                  )
                }
              >
                <span className="truncate">{target.name}</span>
                <span className="text-ink-muted">{target.currency}</span>
              </Button>
            </li>
          ))}
        </ul>
      </ResponsiveDialog>
      <ResponsiveDialog
        open={imported !== null}
        onOpenChange={(open) => !open && setImported(null)}
        title={t("import.title")}
        closeLabel={t("close")}
      >
        {imported && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-ink-soft">
              {t("import.summary", { file: imported.name, count: imported.items.length })}
            </p>
            {imported.skipped > 0 && (
              <p className="text-sm text-ink-muted">{t("import.skipped", { count: imported.skipped })}</p>
            )}
            {imported.truncated && (
              <p className="text-sm text-ink-muted">{t("import.truncated", { max: LIMITS.perImport })}</p>
            )}
            <ul className="max-h-48 overflow-y-auto rounded-lg border border-line px-3 py-2 text-sm text-ink-soft">
              {imported.items.slice(0, 8).map((item, index) => (
                <li key={index} className="truncate">
                  {item.name}
                </li>
              ))}
              {imported.items.length > 8 && (
                <li className="text-ink-muted">{t("import.more", { count: imported.items.length - 8 })}</li>
              )}
            </ul>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={() => setImported(null)}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                disabled={addItems.isPending}
                onClick={() => {
                  const file = imported;
                  setImported(null);
                  create(file.items, "import");
                }}
              >
                {t("import.confirm", { count: imported.items.length })}
              </Button>
            </div>
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
