"use client";

import { useEffect, useMemo, useState } from "react";
import { GlobeIcon, MailSearchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { contactName } from "../types";
import {
  emailLookupKeys,
  useEmailLookupDriver,
  useEmailLookupProgress,
  useRequestEmailLookup,
} from "./client";
import { isFinished, isRunning, isWebEmail, type LookupRequestResult } from "./types";

/** Contacts the bulk dialog offers at once. */
const BULK_LIMIT = 200;

/** The small "from website" label beside an address found on the company's website. */
export function WebEmailBadge({
  source,
  className,
}: {
  source: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations("contacts.emailLookup");
  if (!isWebEmail(source)) return null;
  return (
    <StatusPill
      tone="teal"
      className={cn("h-5 px-2 text-[11px]", className)}
      title={t("fromWebTitle")}
    >
      <GlobeIcon aria-hidden />
      {t("fromWeb")}
    </StatusPill>
  );
}

/**
 * "Looking for e-mails on company websites… 12 of 40" above a list while the
 * company has lookups waiting; it also works them off while it is shown.
 * When the batch ends it says how many it found until closed.
 */
export function EmailLookupBanner({ className }: { className?: string }) {
  const t = useTranslations("contacts.emailLookup");
  const settings = useFormatSettings();
  const n = (value: number) => formatNumber(value, {}, settings);
  const progress = useEmailLookupProgress().data;
  useEmailLookupDriver(progress);
  const running = isRunning(progress);
  // A batch that just ended stays for two minutes: "done, found 18 of 40" until closed.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const signature = progress ? `${progress.total}:${progress.found}` : null;

  if (running && progress) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "flex flex-col gap-2 rounded-card border border-teal/30 bg-teal/5 px-4 py-3",
          className,
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
          <MailSearchIcon
            aria-hidden
            className="size-4 shrink-0 text-teal motion-safe:animate-pulse"
          />
          <span>{t("progress", { done: n(progress.done), total: n(progress.total) })}</span>
          {progress.found > 0 && (
            <span className="text-xs text-ink-muted">
              {t("progressFound", { found: progress.found })}
            </span>
          )}
        </div>
        <ProgressBar
          value={progress.done}
          max={progress.total}
          size="sm"
          label={t("progressLabel")}
        />
      </div>
    );
  }
  const finished = isFinished(progress) && signature !== dismissed ? progress : null;
  if (!finished) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-3 rounded-card border border-green/30 bg-green/5 px-4 py-3 text-sm text-ink",
        className,
      )}
    >
      <MailSearchIcon aria-hidden className="size-4 shrink-0 text-green" />
      <span className="flex-1">
        {t("finished", { found: finished.found, total: finished.total })}
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("dismiss")}
        title={t("dismiss")}
        onClick={() => setDismissed(signature)}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}

/** The latest lookup of one contact, read through row level security. */
function useLatestLookup(contactId: string, enabled: boolean) {
  const { user } = useSession();
  return useQuery({
    queryKey: [...emailLookupKeys.progress(user.id), "contact", contactId],
    enabled,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("contact_email_lookups")
        .select("status, reason")
        .eq("contact_id", contactId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

function requestError(t: ReturnType<typeof useTranslations>, result: LookupRequestResult) {
  if (result.ok) return null;
  return t(`errors.${result.code}`);
}

/**
 * "Try to find the e-mail" for a contact with a website and no address (an
 * older one, or one the generation left without). Shows what the last
 * lookup ended with; while it runs, the banner on the page works it off.
 */
export function FindEmailButton({ contactId }: { contactId: string }) {
  const t = useTranslations("contacts.emailLookup");
  const request = useRequestEmailLookup();
  const progress = useEmailLookupProgress().data;
  const latest = useLatestLookup(contactId, true);
  const [message, setMessage] = useState<string | null>(null);
  const status = latest.data?.status;
  const waiting = status === "queued" || status === "running";

  // The job of this contact ends with the batch: read its result again.
  const running = isRunning(progress);
  const refetch = latest.refetch;
  useEffect(() => {
    if (!running) void refetch();
  }, [running, refetch]);

  async function find() {
    setMessage(null);
    const result = await request.mutateAsync({ contactIds: [contactId], origin: "manual" });
    if (!result.ok) setMessage(requestError(t, result));
    else if (result.queued === 0)
      setMessage(result.limited > 0 ? t("limited", { count: result.limited }) : t("nothingToDo"));
    void latest.refetch();
  }

  const outcome =
    status === "none"
      ? t("status.none")
      : status === "failed" && latest.data?.reason === "robots"
        ? t("status.robots")
        : status === "failed"
          ? t("status.failed")
          : null;

  return (
    <div className="flex flex-col gap-1.5">
      {waiting ? (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
          <MailSearchIcon aria-hidden className="size-4 text-teal motion-safe:animate-pulse" />
          {t("searching")}
        </p>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          title={t("findTitle")}
          data-tutorial="contact-find-email"
          disabled={request.isPending}
          onClick={() => void find()}
        >
          <MailSearchIcon aria-hidden data-icon="inline-start" />
          {t("find")}
        </Button>
      )}
      {!waiting && outcome && !message && <p className="text-xs text-ink-muted">{outcome}</p>}
      {message && <p className="text-xs text-ink-muted">{message}</p>}
    </div>
  );
}

type Candidate = {
  id: string;
  company_name: string | null;
  first_name: string | null;
  last_name: string | null;
  website: string | null;
};

/** Contacts of the view (a table, or all) that have a website and no e-mail. */
function useLookupCandidates(tableId: string | null, enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...emailLookupKeys.progress(user.id), "candidates", tableId],
    enabled,
    staleTime: 0,
    queryFn: async (): Promise<Candidate[]> => {
      let query = createClient()
        .from("contact_list")
        .select("id, company_name, first_name, last_name, website")
        .eq("user_id", workspaceId)
        .is("email", null)
        .not("website", "is", null)
        .neq("website", "")
        .order("created_at", { ascending: false })
        .limit(BULK_LIMIT);
      if (tableId) query = query.eq("table_id", tableId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []).flatMap((row) => (row.id ? [{ ...row, id: row.id }] : []));
    },
  });
}

/**
 * "Find e-mails…": the contacts of the view with a website and no e-mail,
 * all chosen; the person unticks what not to look up.
 */
export function FindEmailsDialog({
  open,
  onOpenChange,
  tableId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tableId: string | null;
}) {
  const t = useTranslations("contacts.emailLookup");
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("bulk.title")}
      closeLabel={t("bulk.close")}
      className="w-[min(100vw-32px,560px)]"
    >
      {open && <FindEmailsForm tableId={tableId} onDone={() => onOpenChange(false)} />}
    </ResponsiveDialog>
  );
}

function FindEmailsForm({ tableId, onDone }: { tableId: string | null; onDone: () => void }) {
  const t = useTranslations("contacts.emailLookup");
  const settings = useFormatSettings();
  const candidates = useLookupCandidates(tableId, true);
  const request = useRequestEmailLookup();
  const list = useMemo(() => candidates.data ?? [], [candidates.data]);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const chosen = list.filter((item) => !unticked.has(item.id));

  async function submit() {
    setError(null);
    const result = await request.mutateAsync({
      contactIds: chosen.map((item) => item.id),
      origin: "bulk",
    });
    if (!result.ok) {
      setError(requestError(t, result));
      return;
    }
    if (result.queued === 0) {
      setError(result.limited > 0 ? t("limited", { count: result.limited }) : t("nothingToDo"));
      return;
    }
    onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">{t("bulk.description")}</p>
      {candidates.isPending ? (
        <div className="flex flex-col gap-2" aria-label={t("bulk.loading")}>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-11 rounded-xl" />
          ))}
        </div>
      ) : candidates.isError ? (
        <FormAlert>{t("bulk.loadFailed")}</FormAlert>
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-muted">{t("bulk.none")}</p>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
            <Checkbox
              checked={unticked.size === 0}
              indeterminate={unticked.size > 0 && unticked.size < list.length}
              onCheckedChange={(checked) =>
                setUnticked(checked ? new Set() : new Set(list.map((item) => item.id)))
              }
            />
            {t("bulk.selectAll")}
          </label>
          <ul className="flex max-h-[45vh] flex-col overflow-y-auto rounded-xl border border-line">
            {list.map((item) => (
              <li key={item.id} className="border-b border-line/60 last:border-b-0">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
                  <Checkbox
                    checked={!unticked.has(item.id)}
                    onCheckedChange={(checked) =>
                      setUnticked((previous) => {
                        const next = new Set(previous);
                        if (checked) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      })
                    }
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm text-ink">{contactName(item)}</span>
                    <span className="truncate text-xs text-ink-muted">{item.website}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {list.length >= BULK_LIMIT && (
            <p className="text-xs text-ink-muted">
              {t("bulk.more", { count: formatNumber(BULK_LIMIT, {}, settings) })}
            </p>
          )}
        </>
      )}
      <p className="text-xs text-ink-muted">{t("legal")}</p>
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("bulk.cancel")}
        </Button>
        <Button
          type="button"
          disabled={chosen.length === 0 || request.isPending}
          onClick={() => void submit()}
        >
          <MailSearchIcon aria-hidden data-icon="inline-start" />
          {t("bulk.submit", { count: formatNumber(chosen.length, {}, settings) })}
        </Button>
      </div>
    </div>
  );
}
