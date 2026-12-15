"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ContactRoundIcon, PhoneOffIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import type { MoveResult } from "@/features/contacts/move-contact-dialog";
import {
  useContactList,
  useContactTables,
  useOpenDeals,
  useTableCounts,
} from "@/features/contacts/queries";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { scopeOf } from "@/features/account/workspace";
import { movedOutOfSight, visibleTables } from "@/features/workers/data-scope";
import { TableSwitcher } from "@/features/contacts/table-switcher";
import { ContactViewBar } from "@/features/contacts/contact-view-bar";
import { useContactView } from "@/features/contacts/list-prefs";
import { isEmptyView, VIEW_PARAMS } from "@/features/contacts/list-view";
import { useFields } from "@/features/contacts/table-queries";
import { useContactTotal } from "@/features/contacts/queries";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MarkSeenOnVisit } from "@/features/game/mark-seen-on-visit";
import { CallWindowNotice } from "@/features/grady/call-window";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { CallContactPanel } from "./call-contact-panel";
import { EmailLookupBanner } from "@/features/contacts/emails/ui";
import { CallList } from "./call-list";
import { BestIndustriesCard } from "./best-industries-card";
import { BestTimeCard } from "./best-time-card";
import { TimerCard } from "./timer-card";

// The charts library is large; the list and the timer never wait for it.
const StatsCard = dynamic(() => import("./stats-card").then((module) => module.StatsCard), {
  ssr: false,
  loading: () => <Skeleton className="h-[34rem] rounded-card" />,
});

export function ColdCallingView() {
  const t = useTranslations("coldCalling");
  const tNav = useTranslations("nav");
  const [term, setTerm] = useState("");
  const debounced = useDebouncedValue(term.trim(), 250);
  const [picked, setPicked] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [moved, setMoved] = useState<MoveResult | null>(null);

  const tablesQuery = useContactTables();
  const counts = useTableCounts().data;
  const scope = scopeOf(useWorkspace());
  // Every table, for moving; the tabs only of the ones the worker sees (32.1).
  const allTables = useMemo(() => tablesQuery.data ?? [], [tablesQuery.data]);
  const tables = useMemo(() => visibleTables(allTables, scope), [allTables, scope]);
  const unreached = tables.find((table) => table.system_key === "unreached");
  // Unreached is the work list; the others are a quick look.
  const tableId =
    picked && tables.some((table) => table.id === picked)
      ? picked
      : (unreached?.id ?? tables.find((table) => table.system_key !== "clients")?.id);

  // The same sort and filters as the list of contacts (36.2): in the address, saved per person.
  const fieldsQuery = useFields();
  const tableFields = useMemo(
    () =>
      fieldsQuery.data ? fieldsQuery.data.filter((field) => field.table_id === tableId) : null,
    [fieldsQuery.data, tableId],
  );
  const { view, setView, defs } = useContactView("calling", tableId ?? null, tableFields);
  const listQuery = useContactList({ term: debounced, tableId: tableId ?? null, view });
  const totalQuery = useContactTotal({ term: debounced, tableId: tableId ?? null, view });
  const narrowed = debounced !== "" || !isEmptyView(view);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const contacts = useMemo(() => listQuery.data?.pages.flat() ?? [], [listQuery.data]);
  const pageIds = useMemo(
    () => (listQuery.data?.pages ?? []).map((page) => page.map((contact) => contact.id)),
    [listQuery.data],
  );
  const openDeals = useOpenDeals(pageIds, useCan("pipeline", "view")).deals;
  const pending = tablesQuery.isPending || !tableId || listQuery.isPending;

  /** The moved contact slides out of the list and the next one opens, so calling goes on. */
  function handleMoved(contactId: string, result: MoveResult) {
    setMoved(result);
    if (result.table.id === tableId) return;
    const index = contacts.findIndex((contact) => contact.id === contactId);
    const next = contacts[index + 1] ?? contacts[index - 1] ?? null;
    setOpenId(next && next.id !== contactId ? next.id : null);
  }

  return (
    <div className="flex flex-col gap-6">
      <MarkSeenOnVisit section="coldCalling" />
      <PageHeader title={tNav("coldCalling")} description={t("description")} />
      <CallWindowNotice />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <section
          aria-label={t("list.label")}
          data-tutorial="call-list"
          className="flex min-w-0 flex-col gap-3"
        >
          {tables.length > 0 && (
            <TableSwitcher
              tables={tables.filter((table) => table.system_key !== "clients")}
              counts={counts}
              value={tableId ?? null}
              showAll={false}
              onChange={(id) => {
                setPicked(id);
                setOpenId(null);
                // The sort and filters belong to a table: the next one brings its own.
                const params = new URLSearchParams(searchParams.toString());
                for (const name of VIEW_PARAMS) params.delete(name);
                const query = params.toString();
                router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
              }}
            />
          )}
          <div className="relative">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
            />
            <Input
              type="search"
              aria-label={t("list.search")}
              data-tutorial="call-search"
              placeholder={t("list.searchPlaceholder")}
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
            tableId={tableId ?? null}
            alwaysSort
          />
          <EmailLookupBanner />
          <p role="status" aria-live="polite" className="min-h-5 text-sm text-green">
            {moved &&
              (moved.meetingBooked
                ? t("list.movedWithMeeting", { name: moved.table.name })
                : t("list.moved", { name: moved.table.name }))}
            {moved?.deal && ` ${t("list.dealCreated", { title: moved.deal.title })}`}
            {moved && movedOutOfSight(moved.table.id, scope) && ` ${t("list.movedOutOfSight")}`}
          </p>

          {pending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3, 4, 5].map((key) => (
                <Skeleton key={key} className="h-15 rounded-card" />
              ))}
            </div>
          ) : listQuery.isError || tablesQuery.isError ? (
            <FormAlert>{t("list.loadFailed")}</FormAlert>
          ) : contacts.length === 0 ? (
            <EmptyState
              icon={narrowed ? <SearchIcon /> : <PhoneOffIcon />}
              title={narrowed ? t("list.noMatch") : t("list.emptyTitle")}
              description={narrowed ? undefined : t("list.emptyDescription")}
              guide={narrowed ? undefined : "coldCalling"}
              action={
                !narrowed && (
                  <Link href="/app/kontakty" className={buttonVariants()}>
                    <ContactRoundIcon aria-hidden data-icon="inline-start" />
                    {t("list.emptyAction")}
                  </Link>
                )
              }
            />
          ) : (
            <>
              <CallList
                contacts={contacts}
                openId={openId}
                onOpen={(contact) => setOpenId(contact.id)}
                deals={openDeals}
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
            </>
          )}
        </section>

        <aside aria-label={t("aside")} className="order-first flex flex-col gap-6 lg:order-none">
          <TimerCard />
          <StatsCard />
          <BestTimeCard />
          <BestIndustriesCard />
        </aside>
      </div>

      <CallContactPanel
        contactId={openId}
        tables={allTables}
        onClose={() => setOpenId(null)}
        onMoved={handleMoved}
      />
    </div>
  );
}
