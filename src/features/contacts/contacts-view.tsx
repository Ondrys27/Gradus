"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTimeZone } from "next-intl";
import {
  FileUpIcon,
  InfoIcon,
  MailSearchIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  UsersIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MoreMenu, MoreMenuItem } from "@/components/ui/more-menu";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { sumByCurrency } from "@/features/pipeline/board-logic";
import { contactDraftFromText } from "@/features/search/search-logic";
import { formatCurrency } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useUrlIntent } from "@/lib/use-url-intent";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { scopeOf } from "@/features/account/workspace";
import { visibleTables } from "@/features/workers/data-scope";
import { MOVED_PARAM } from "./moved-param";
import { ContactFormDialog } from "./contact-form-dialog";
import { ContactList } from "./contact-list";
import { EmailLookupBanner, FindEmailsDialog } from "./emails/ui";
import { GenerateContactsDialog } from "./generate-contacts-dialog";
import {
  useContactList,
  useContactTables,
  useContactTotal,
  useTableCounts,
  useWonDeals,
  type WonDealsByContact,
} from "./queries";
import { ContactViewBar, sortAfterClick } from "./contact-view-bar";
import { useContactColumns, useContactView } from "./list-prefs";
import { fieldColumnKey, isEmptyView, VIEW_PARAMS } from "./list-view";
import { useFields } from "./table-queries";
import { useSession } from "@/features/account/queries";
import { TableSwitcher } from "./table-switcher";
import type { ContactDraft } from "./schemas";
import type { ContactListItem } from "./types";
import { MarkSeenOnVisit } from "@/features/game/mark-seen-on-visit";
import { useFilterCount } from "./assign/queries";
import { SelectionBar } from "./assign/selection-bar";
import {
  EMPTY_SELECTION,
  headerState,
  isSelected,
  selectAllByFilter,
  toggleRow,
  toggleShown,
  type Selection,
} from "./assign/selection";
import { cn } from "@/lib/utils";

// The file reader (fflate) loads only when someone imports (36.1).
const ImportContactsDialog = dynamic(
  () => import("./assign/import-dialog").then((module) => module.ImportContactsDialog),
  { ssr: false },
);

/** The selected table lives in the address, so Back from a contact returns to it. */
const TABLE_PARAM = "table";

export function ContactsView() {
  const t = useTranslations("contacts");
  const tNav = useTranslations("nav");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [term, setTerm] = useState("");
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState<Partial<ContactDraft> | undefined>(undefined);
  const [generating, setGenerating] = useState(false);
  const [findingEmails, setFindingEmails] = useState(false);
  const [importing, setImporting] = useState(false);
  // Each action has its own right; what may not happen is hidden (RLS refuses it anyway).
  const canCreate = useCan("contacts", "create");
  const canGenerate = useCan("contacts", "generate");
  const canEditTables = useCan("contacts", "update");
  // Looking up e-mails changes contacts: the right to edit them or to call (as the database says).
  const canCall = useCan("cold_calling", "call");
  const canFindEmails = canEditTables || canCall;

  // The search opens a new contact (with what was typed) or contact generation here.
  useUrlIntent(
    "new",
    (value, params) => {
      if (value === "contact") {
        if (!canCreate) return;
        setPrefill(contactDraftFromText(params.get("name") ?? ""));
        setCreating(true);
      } else if (value === "generate") {
        if (canGenerate) setGenerating(true);
      }
    },
    ["name"],
  );
  const debounced = useDebouncedValue(term.trim(), 250);

  const tablesQuery = useContactTables();
  const counts = useTableCounts().data;
  const workspace = useWorkspace();
  const scope = scopeOf(workspace);
  // Giving contacts to people and changing owners: only the owner of the company (36.1).
  const canAssign = workspace.role === "owner" && !workspace.readOnly && !workspace.preview;
  // The tabs only of the tables the worker sees (32.1); moving offers what they may move into.
  const allTables = useMemo(() => tablesQuery.data ?? [], [tablesQuery.data]);
  const tableList = useMemo(() => visibleTables(allTables, scope), [allTables, scope]);
  const tables = useMemo(() => new Map(allTables.map((table) => [table.id, table])), [allTables]);
  // Back from a contact moved into a table the worker does not see (32.1).
  const movedAway = searchParams.get(MOVED_PARAM) !== null;

  const requested = searchParams.get(TABLE_PARAM);
  const tableId =
    requested && tableList.some((table) => table.id === requested) ? requested : null;
  const selected = tableId ? tables.get(tableId) : undefined;
  const isClients = selected?.system_key === "clients";

  // The sort, filters and columns of this table (36.2): in the address and saved per person.
  const fieldsQuery = useFields();
  const tableFields = useMemo(
    () =>
      fieldsQuery.data
        ? fieldsQuery.data.filter((field) => tableId !== null && field.table_id === tableId)
        : null,
    [fieldsQuery.data, tableId],
  );
  const { view, setView, defs } = useContactView("contacts", tableId, tableFields);
  const defaultColumns = useMemo(
    () => [
      "phone",
      "email",
      ...(tableId === null || isClients ? ["table"] : []),
      "lastContact",
      ...(tableFields ?? [])
        .slice(0, 3)
        .map((field) => fieldColumnKey(field.id)),
    ],
    [tableId, isClients, tableFields],
  );
  const columnPrefs = useContactColumns("contacts", tableId, defs, defaultColumns);
  const filtering = !isEmptyView(view);

  const listQuery = useContactList({ term: debounced, tableId, view }, { keepPrevious: true });
  const totalQuery = useContactTotal({ term: debounced, tableId, view });
  const contacts = useMemo(() => listQuery.data?.pages.flat() ?? [], [listQuery.data]);
  const shownIds = useMemo(() => contacts.map((contact) => contact.id), [contacts]);
  // The picked rows belong to one table and one search: another one starts afresh.
  const [picked, setPicked] = useState<{ key: string; selection: Selection }>({
    key: "",
    selection: EMPTY_SELECTION,
  });
  const pickKey = `${tableId ?? ""}|${debounced}|${JSON.stringify({ ...view, sort: null })}`;
  const selection = picked.key === pickKey ? picked.selection : EMPTY_SELECTION;
  const setSelection = (next: Selection) => setPicked({ key: pickKey, selection: next });
  const picking = canAssign && (selection.ids.size > 0 || selection.all);
  const { user } = useSession();
  const timeZone = useTimeZone() ?? "UTC";
  const filterScope = { tableId, term: debounced, view, userId: user.id, timeZone };
  const total = useFilterCount(filterScope, picking).data ?? null;
  const wonDealPages = useMemo(
    () =>
      isClients
        ? (listQuery.data?.pages ?? []).map((page) => page.map((contact) => contact.id))
        : [],
    [isClients, listQuery.data],
  );
  const wonDeals = useWonDeals(wonDealPages);
  const searching = debounced !== "";

  function selectTable(id: string | null) {
    const params = new URLSearchParams(searchParams);
    if (id) params.set(TABLE_PARAM, id);
    else params.delete(TABLE_PARAM);
    // The sort and filters belong to a table: the next one brings its own.
    for (const name of VIEW_PARAMS) params.delete(name);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  // Wait for the tables before trusting a table id from the address.
  const pending = listQuery.isPending || (requested !== null && tablesQuery.isPending);

  return (
    <div className="flex flex-col gap-6">
      <MarkSeenOnVisit section="contacts" />
      <PageHeader
        title={tNav("contacts")}
        description={t("description")}
        actions={
          (canCreate || canGenerate || canEditTables || canFindEmails) && (
            <>
              {(canGenerate || canEditTables || canFindEmails || canCreate) && (
                <MoreMenu label={t("actions.more")} data-tutorial="contacts-more">
                  {canGenerate && (
                    <MoreMenuItem
                      label={t("actions.generate")}
                      icon={<SparklesIcon aria-hidden />}
                      data-tutorial="contact-generate"
                      onSelect={() => setGenerating(true)}
                    />
                  )}
                  {canCreate && (
                    <MoreMenuItem
                      label={t("import.open")}
                      icon={<FileUpIcon aria-hidden />}
                      data-tutorial="contact-import"
                      onSelect={() => setImporting(true)}
                    />
                  )}
                  {canFindEmails && (
                    <MoreMenuItem
                      label={t("emailLookup.bulk.open")}
                      icon={<MailSearchIcon aria-hidden />}
                      data-tutorial="contact-find-emails"
                      onSelect={() => setFindingEmails(true)}
                    />
                  )}
                  {canEditTables && (
                    <MoreMenuItem
                      label={t("actions.editTables")}
                      icon={<PencilIcon aria-hidden />}
                      data-tutorial="contact-tables-edit"
                      href="/app/kontakty/tabulky"
                    />
                  )}
                </MoreMenu>
              )}
              {canCreate && (
                <Button
                  data-tutorial="contact-new"
                  onClick={() => {
                    setPrefill(undefined);
                    setCreating(true);
                  }}
                >
                  <PlusIcon aria-hidden data-icon="inline-start" />
                  {t("actions.newContact")}
                </Button>
              )}
            </>
          )
        }
      />

      <div className="flex flex-col gap-3">
        {movedAway && (
          <p role="status" className="text-sm text-green" data-testid="contact-moved-away">
            {t("move.movedAway")}
          </p>
        )}
        {tableList.length > 0 && (
          <TableSwitcher
            tables={tableList}
            counts={counts}
            value={tableId}
            onChange={selectTable}
          />
        )}
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
          />
          <Input
            type="search"
            aria-label={t("search.label")}
            data-tutorial="contact-search"
            placeholder={t("search.placeholder")}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            className="pl-10"
          />
        </div>
        <ContactViewBar
          defs={defs}
          view={view}
          onView={setView}
          total={totalQuery.data ?? null}
          shown={contacts.length}
          tableId={tableId}
          columns={{
            keys: columnPrefs.keys,
            onChange: columnPrefs.setKeys,
            defaults: defaultColumns,
          }}
        />
        <EmailLookupBanner />
        {isClients && (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <InfoIcon aria-hidden className="size-4 shrink-0" />
            {t("tables.clientsHint")}
          </p>
        )}
      </div>

      {pending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((key) => (
            <Skeleton key={key} className="h-16 rounded-card" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <EmptyState
          icon={<UsersIcon />}
          title={t("loadFailed")}
          action={
            <Button variant="outline" onClick={() => void listQuery.refetch()}>
              {t("retry")}
            </Button>
          }
        />
      ) : contacts.length === 0 ? (
        searching ? (
          <EmptyState
            icon={<SearchIcon />}
            title={t("search.emptyTitle")}
            description={t("search.emptyDescription", { term: debounced })}
          />
        ) : filtering ? (
          <EmptyState
            icon={<SearchIcon />}
            title={t("view.emptyTitle")}
            description={t("view.emptyDescription")}
            action={
              <Button
                variant="outline"
                onClick={() => setView({ sort: null, conds: [], quick: [] })}
              >
                {t("view.clearFilters")}
              </Button>
            }
          />
        ) : selected ? (
          <EmptyState
            icon={<UsersIcon />}
            title={t("tables.emptyTitle", { name: selected.name })}
            description={isClients ? t("tables.clientsEmpty") : t("tables.emptyDescription")}
          />
        ) : (
          <EmptyState
            icon={<UsersIcon />}
            title={t("empty.title")}
            description={t("empty.description")}
            guide="contacts"
            action={
              canCreate && (
                <Button
                  data-tutorial="contact-new"
                  onClick={() => {
                    setPrefill(undefined);
                    setCreating(true);
                  }}
                >
                  <PlusIcon aria-hidden data-icon="inline-start" />
                  {t("actions.newContact")}
                </Button>
              )
            }
            secondary={
              canGenerate && (
                <Button variant="outline" onClick={() => setGenerating(true)}>
                  <SparklesIcon aria-hidden data-icon="inline-start" />
                  {t("actions.generate")}
                </Button>
              )
            }
          />
        )
      ) : (
        <div
          aria-busy={listQuery.isPlaceholderData || undefined}
          className={cn(
            "flex flex-col gap-6 transition-opacity motion-reduce:transition-none",
            listQuery.isPlaceholderData && "opacity-60",
          )}
        >
          {canAssign && (
            <SelectionBar
              selection={selection}
              shown={shownIds}
              total={total}
              filter={filterScope}
              onSelectAll={() => setSelection(selectAllByFilter(selection))}
              onClear={() => setSelection(EMPTY_SELECTION)}
            />
          )}
          <ContactList
            contacts={contacts}
            columns={columnPrefs.columns}
            sort={view.sort}
            onSort={(col) => setView(sortAfterClick(view, col))}
            tables={tables}
            select={
              canAssign
                ? {
                    isSelected: (id) => isSelected(selection, id),
                    onToggle: (id, shift) => setSelection(toggleRow(selection, shownIds, id, shift)),
                    header: headerState(selection, shownIds),
                    onToggleShown: () => setSelection(toggleShown(selection, shownIds)),
                  }
                : undefined
            }
            extraLabel={isClients ? t("tables.wonDeals") : undefined}
            renderExtra={
              isClients
                ? (contact) => <ClientDeals contact={contact} deals={wonDeals} />
                : undefined
            }
          />
          {listQuery.hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={listQuery.isFetchingNextPage}
              onClick={() => void listQuery.fetchNextPage()}
            >
              {listQuery.isFetchingNextPage ? t("list.loadingMore") : t("list.loadMore")}
            </Button>
          )}
        </div>
      )}

      <GenerateContactsDialog
        open={generating}
        onOpenChange={setGenerating}
        onShowNew={() => {
          const unreached = tableList.find((table) => table.system_key === "unreached");
          setTerm("");
          selectTable(unreached?.id ?? null);
        }}
      />
      <FindEmailsDialog open={findingEmails} onOpenChange={setFindingEmails} tableId={tableId} />
      {importing && (
        <ImportContactsDialog
          open={importing}
          onOpenChange={setImporting}
          tables={tableList}
          onShowTable={(id) => {
            setTerm("");
            selectTable(id);
          }}
        />
      )}
      <ContactFormDialog
        open={creating}
        onOpenChange={setCreating}
        initial={prefill}
        onCreated={(contact) => router.push(`/app/kontakty/${contact.id}`)}
      />
    </div>
  );
}

/** "2 deals · 45 000 Kč"; currencies are added up separately, never converted. */
function ClientDeals({ contact, deals }: { contact: ContactListItem; deals: WonDealsByContact }) {
  const t = useTranslations("contacts.tables");
  const settings = useFormatSettings();
  const seeAmounts = useCan("pipeline", "see_amounts");
  const own = deals[contact.id];
  if (!own) return <Skeleton className="h-4 w-20" />;
  const totals = (seeAmounts ? sumByCurrency(own) : [])
    .map(({ currency, total }) => formatCurrency(total, currency, settings))
    .join(" + ");
  return (
    <span className="text-sm text-green">
      {t("dealCount", { count: own.length })}
      {totals && <span className="text-ink-soft"> · {totals}</span>}
    </span>
  );
}
