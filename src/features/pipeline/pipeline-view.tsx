"use client";

import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckIcon, KanbanIcon, PencilIcon, PlusIcon, TagsIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MoreMenu, MoreMenuItem } from "@/components/ui/more-menu";
import { FormAlert } from "@/components/ui/form-alert";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserSettings } from "@/features/account/queries";
import { MeetingSurveyDialog, type SurveyTarget } from "@/features/dashboard/meeting-survey-dialog";
import { useFeedbackMoment, useFeedbackStatus, useMarkFeedback } from "@/features/dashboard/feedback-queries";
import { asksAfterMeeting } from "@/features/dashboard/survey-trigger";
import { useAwardXp, useGameCelebrate } from "@/features/game/queries";
import { useSession } from "@/features/account/queries";
import { useMinuteClock } from "@/features/crm-tasks/use-task-dialogs";
import { track } from "@/lib/analytics/client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useUrlIntent } from "@/lib/use-url-intent";
import { Board } from "./board";
import { groupDealsByStage, moveKind, reorderStages, sortStages } from "./board-logic";
import { DealDetail } from "./deal-detail";
import { DealFilterBar } from "./deal-filter-bar";
import {
  activeDealFilters,
  countDealTasks,
  dealFiltersToSearch,
  filterDeals,
  parseDealFilters,
  type DealFilterKey,
  type DealFilters,
} from "./filters";
import { isHealthTile, type HealthTile } from "./health";
import { PipelineHealthPanel } from "./health-tiles";
import { DealFormDialog } from "./deal-form-dialog";
import { DealEntryDialog } from "./history/entry-dialog";
import { DealEntryOpener } from "./history/entry-opener";
import { LostReasonDialog } from "./lost-reason-dialog";
import {
  useContactDealIds,
  useDealRow,
  useDealTaskSignals,
  useDeals,
  useMoveDeal,
  useRenameStage,
  useReorderStages,
  useStages,
} from "./queries";
import { usePipelineHealth } from "./use-pipeline-health";
import { AddStageDialog, RemoveStageDialog } from "./stage-dialogs";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { canDo, scopeOf } from "@/features/account/workspace";
import { dealsInSight, visibleStages } from "@/features/workers/data-scope";
import type { Deal, Stage } from "./types";
import { MarkSeenOnVisit } from "@/features/game/mark-seen-on-visit";
import { PriceListsDialog } from "@/features/price-lists/price-lists-dialog";
import { PRICE_LISTS_PARAM } from "@/features/price-lists/types";

export function PipelineView() {
  const t = useTranslations("pipeline");
  const tNav = useTranslations("nav");
  const celebrate = useGameCelebrate();
  const awardXp = useAwardXp();
  const settings = useUserSettings();
  const stagesQuery = useStages();
  const dealsQuery = useDeals();
  const move = useMoveDeal();
  const rename = useRenameStage();
  const reorder = useReorderStages();
  // Each action needs its own right; what may not happen is hidden (the database refuses it anyway).
  const canCreate = useCan("pipeline", "create");
  const canMove = useCan("pipeline", "change_stage");
  const canManageStages = useCan("pipeline", "update");
  const canSeePriceLists = useCan("price_lists", "view");

  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState<{ stageId: string | null } | null>(null);
  const [addingStage, setAddingStage] = useState(false);
  const [removing, setRemoving] = useState<Stage | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  /** Filters and the open tile live in the address; other parameters stay as they are. */
  function replaceSearch(change: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(search);
    change(params);
    const text = params.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  }
  // Price lists (36.3) open over the board: ?priceLists=all or =<list id>.
  const priceLists = canSeePriceLists ? searchParams.get(PRICE_LISTS_PARAM) : null;
  function setPriceLists(next: string | null) {
    replaceSearch((params) => {
      if (next) params.set(PRICE_LISTS_PARAM, next);
      else params.delete(PRICE_LISTS_PARAM);
    });
  }
  // The calendar links to a deal as /pipeline?deal=<id>; the panel opens on it.
  const requestedDeal = searchParams.get("deal");
  const [openId, setOpenId] = useState<string | null>(requestedDeal);
  // The search can ask for another deal while the board is already open.
  const [seenRequest, setSeenRequest] = useState(requestedDeal);
  if (requestedDeal !== seenRequest) {
    setSeenRequest(requestedDeal);
    if (requestedDeal) setOpenId(requestedDeal);
  }
  // The quick entry (33.1): a card's ⋯ menu and N give the deal; "Zápis k
  // obchodu" (dashboard, ⌘K) comes as ?new=entry and lets the deal be picked.
  const canWriteEntry = useCan("pipeline", "update");
  const [entryFor, setEntryFor] = useState<{ dealId: string | null; from: "card" | "quick" } | null>(
    null,
  );
  const openEntryFor = useCallback(
    (dealId: string) => setEntryFor({ dealId, from: "card" }),
    [],
  );
  useUrlIntent("new", (value) => {
    if (value === "entry") {
      if (!canWriteEntry) return;
      if (dealsQuery.isPending) return false;
      setEntryFor({ dealId: null, from: "quick" });
      return;
    }
    if (value !== "deal" || !canCreate) return;
    if (stagesQuery.isPending) return false;
    if (stagesQuery.data?.length) setCreating({ stageId: null });
  });
  const [askingLost, setAskingLost] = useState<Deal | null>(null);
  const [lostStage, setLostStage] = useState<Stage | null>(null);
  const [survey, setSurvey] = useState<SurveyTarget | null>(null);
  // The survey after a meeting only for a settled account (32.3).
  const feedback = useFeedbackStatus();
  const feedbackMoment = useFeedbackMoment(feedback.data);
  const markFeedback = useMarkFeedback();
  const [notice, setNotice] = useState<"moveFailed" | "renameFailed" | null>(null);

  // A worker who sees only some stages gets only their columns (32.1); "View as"
  // narrows the owner's deals the way the database narrows the worker's.
  const workspace = useWorkspace();
  const scope = scopeOf(workspace);
  const stages = useMemo(
    () => sortStages(visibleStages(stagesQuery.data ?? [], scope)),
    [stagesQuery.data, scope],
  );
  const deals = useMemo(() => {
    const all = dealsQuery.data ?? [];
    if (!workspace.preview) return all;
    return dealsInSight(
      all,
      scope,
      !canDo(workspace, "pipeline", "view_all"),
      workspace.preview.userId,
    );
  }, [dealsQuery.data, workspace, scope]);

  const { user } = useSession();
  const formatSettings = useFormatSettings();
  const now = useMinuteClock();
  const filters = useMemo(() => parseDealFilters(new URLSearchParams(search)), [search]);
  const filtering = activeDealFilters(filters).length > 0;
  const signals = useDealTaskSignals();
  const contactDeals = useContactDealIds(filters.contact);
  const taskCounts = useMemo(
    () => countDealTasks(signals.data?.tasks ?? [], now),
    [signals.data, now],
  );
  const shownDeals = useMemo(
    () =>
      filterDeals(deals, filters, {
        now,
        settings: formatSettings,
        userId: user.id,
        tasks: taskCounts,
        contactDeals: contactDeals.data ?? null,
      }),
    [deals, filters, now, formatSettings, user.id, taskCounts, contactDeals.data],
  );

  // Each lost stage's column filters its own deals on top of the filters above the board.
  const dealsByStage = useMemo(() => groupDealsByStage(stages, shownDeals), [stages, shownDeals]);

  const health = usePipelineHealth();
  const tileParam = searchParams.get("tile");
  const expandedTile: HealthTile | null = isHealthTile(tileParam) ? tileParam : null;

  function expandTile(tile: HealthTile | null) {
    if (tile && health.health) {
      track("pipeline_health_opened", {
        tile,
        from: "pipeline",
        count: health.health[tile].count,
      });
    }
    replaceSearch((params) => {
      if (tile) params.set("tile", tile);
      else params.delete("tile");
    });
  }

  function changeFilters(next: DealFilters, changed: DealFilterKey | null) {
    if (changed) {
      track("pipeline_filtered", { filter: changed, active: activeDealFilters(next).length });
    }
    const text = dealFiltersToSearch(next, new URLSearchParams(search));
    router.replace(`${pathname}${text}`, { scroll: false });
  }

  // A deal opened from a tile may be an old won or lost one the board does not hold.
  const boardDeal = deals.find((deal) => deal.id === openId) ?? null;
  const fallback = useDealRow(openId, !boardDeal && !dealsQuery.isPending);
  const openDeal = boardDeal ?? (openId ? (fallback.data ?? null) : null);

  function celebrateWon(deal: Deal) {
    const celebration = (xp?: number) => ({
      title: t("celebration.title"),
      subtitle: deal.title,
      xp,
    });
    awardXp.mutate(
      {
        reason: "deal_won",
        refId: deal.id,
        celebration: ({ awarded, xp }) => celebration(awarded ? xp : undefined),
        moment: "win",
      },
      // The deal is won either way; a failed award still celebrates it.
      { onError: () => celebrate(celebration(), "win") },
    );
  }

  function runMove(deal: Deal, stage: Stage, lostReason?: string) {
    setNotice(null);
    const from = stages.find((item) => item.id === deal.stage_id);
    move.mutate(
      { deal, stage, lostReason },
      {
        onSuccess: () => {
          if (stage.is_won) celebrateWon(deal);
          // A deal that moves on from the meeting stage has had its meeting: ask how it went.
          if (from && asksAfterMeeting(from, stage, feedback.data ?? null, feedbackMoment)) {
            setSurvey({ dealId: deal.id, dealTitle: deal.title, stageId: from.id });
          }
        },
        onError: () => setNotice("moveFailed"),
      },
    );
  }

  /** Every way of changing a stage (drag, detail) passes here. Lost asks for a reason first. */
  function requestMove(deal: Deal, stage: Stage) {
    if (!canMove) return;
    const kind = moveKind(deal, stage);
    if (kind === "none") return;
    if (kind === "lost") {
      setAskingLost(deal);
      setLostStage(stage);
      return;
    }
    runMove(deal, stage);
  }

  function stopAskingLost() {
    setAskingLost(null);
    setLostStage(null);
  }

  const priceListsButton = canSeePriceLists && (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        track("price_list_opened", { view: "overview" });
        setPriceLists("all");
      }}
    >
      <TagsIcon aria-hidden data-icon="inline-start" />
      {t("actions.priceLists")}
    </Button>
  );

  const headerActions =
    editing && canManageStages ? (
      <Button onClick={() => setEditing(false)}>
        <CheckIcon aria-hidden data-icon="inline-start" />
        {t("actions.doneEditing")}
      </Button>
    ) : !canCreate && !canManageStages && !canSeePriceLists ? null : (
      <>
        {canManageStages && (
          <MoreMenu label={t("actions.more")} data-tutorial="pipeline-more">
            <MoreMenuItem
              label={t("actions.editStages")}
              icon={<PencilIcon aria-hidden />}
              disabled={stages.length === 0}
              data-tutorial="pipeline-edit-stages"
              onSelect={() => setEditing(true)}
            />
            <MoreMenuItem
              label={t("actions.addStage")}
              icon={<PlusIcon aria-hidden />}
              data-tutorial="pipeline-add-stage"
              onSelect={() => setAddingStage(true)}
            />
          </MoreMenu>
        )}
        {priceListsButton}
        {canCreate && (
          <Button
            disabled={stages.length === 0}
            data-tutorial="pipeline-new-deal"
            onClick={() => setCreating({ stageId: null })}
          >
            <PlusIcon aria-hidden data-icon="inline-start" />
            {t("actions.newDeal")}
          </Button>
        )}
      </>
    );

  const entryChoices = useMemo(
    () =>
      deals.map((deal) => ({
        id: deal.id,
        title: deal.title,
        open: deal.won_at === null && deal.lost_at === null,
      })),
    [deals],
  );
  const loading = stagesQuery.isPending || dealsQuery.isPending;
  const failed = stagesQuery.isError || dealsQuery.isError;

  return (
    <DealEntryOpener.Provider value={openEntryFor}>
    <div className="flex flex-col gap-6">
      <MarkSeenOnVisit section="pipeline" />
      <PageHeader title={tNav("pipeline")} description={t("description")} actions={headerActions} />

      {notice && <FormAlert>{t(`notices.${notice}`)}</FormAlert>}

      {!failed && (
        <PipelineHealthPanel
          health={health.health}
          pending={health.pending}
          failed={health.failed}
          onRetry={health.retry}
          stages={stages}
          expanded={expandedTile}
          onExpand={expandTile}
          onOpenDeal={setOpenId}
          dealOpen={openDeal !== null}
        />
      )}

      {!loading && !failed && deals.length > 0 && (
        <DealFilterBar
          filters={filters}
          onChange={changeFilters}
          shown={filtering ? shownDeals.length : deals.length}
          total={deals.length}
        />
      )}

      {loading ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-72 w-72 shrink-0 rounded-card" />
          ))}
        </div>
      ) : failed ? (
        <EmptyState
          icon={<KanbanIcon />}
          title={t("loadFailed")}
          action={
            <Button
              variant="outline"
              onClick={() => {
                void stagesQuery.refetch();
                void dealsQuery.refetch();
              }}
            >
              {t("retry")}
            </Button>
          }
        />
      ) : (
        <>
          {deals.length === 0 && !editing && (
            <EmptyState
              icon={<KanbanIcon />}
              title={t("empty.title")}
              description={t("empty.description")}
              guide="pipeline"
              action={
                canCreate && (
                  <Button onClick={() => setCreating({ stageId: null })}>
                    <PlusIcon aria-hidden data-icon="inline-start" />
                    {t("empty.action")}
                  </Button>
                )
              }
            />
          )}
          <Board
            stages={stages}
            dealsByStage={dealsByStage}
            editing={editing && canManageStages}
            readOnly={!canMove}
            reengageAfterMonths={settings.reengage_after_months}
            onAddStage={() => setAddingStage(true)}
            onAddDeal={canCreate ? (stage) => setCreating({ stageId: stage.id }) : null}
            onOpenDeal={(deal) => setOpenId(deal.id)}
            onMoveDeal={requestMove}
            onReorderStages={(activeId, overId) =>
              reorder.mutate({
                activeId,
                overId,
                changes: reorderStages(stages, activeId, overId).changes,
              })
            }
            onRenameStage={(stage, name) => {
              setNotice(null);
              rename.mutate({ id: stage.id, name }, { onError: () => setNotice("renameFailed") });
            }}
            onRemoveStage={setRemoving}
          />
        </>
      )}

      <DealFormDialog
        open={creating !== null}
        onOpenChange={(open) => {
          if (!open) setCreating(null);
        }}
        stages={stages}
        stageId={creating?.stageId ?? null}
        onCreated={(deal, stage) => {
          if (stage.is_won) celebrateWon(deal);
        }}
      />
      <DealDetail
        deal={openDeal}
        stages={stages}
        onClose={() => {
          setOpenId(null);
          if (requestedDeal) replaceSearch((params) => params.delete("deal"));
        }}
        onRequestMove={requestMove}
      />
      <LostReasonDialog
        deal={askingLost}
        onCancel={stopAskingLost}
        onConfirm={(deal, reason) => {
          if (lostStage) runMove(deal, lostStage, reason);
          stopAskingLost();
        }}
      />
      <MeetingSurveyDialog
        target={survey}
        onClose={() => {
          // Answered or closed: the next request for an opinion waits the interval.
          if (survey) markFeedback.mutate(new Date().toISOString());
          setSurvey(null);
        }}
      />
      <AddStageDialog open={addingStage} onOpenChange={setAddingStage} />
      <PriceListsDialog target={priceLists} onTarget={setPriceLists} />
      <RemoveStageDialog
        stage={removing}
        stages={stages}
        dealCount={removing ? deals.filter((deal) => deal.stage_id === removing.id).length : 0}
        onClose={() => setRemoving(null)}
      />
      <DealEntryDialog
        open={entryFor !== null}
        onOpenChange={(open) => {
          if (!open) setEntryFor(null);
        }}
        choices={entryChoices}
        dealId={entryFor?.dealId ?? null}
        from={entryFor?.from ?? "card"}
      />
    </div>
    </DealEntryOpener.Provider>
  );
}
