"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { StatusPill } from "@/components/ui/status-pill";
import { useSession, useUserSettings } from "@/features/account/queries";
import { salesLive } from "@/features/billing/sales";
import { useExchangeRates } from "@/features/currency/use-exchange-rates";
import { moneyIn } from "@/features/plan/localized";
import { holdsSeat, workerSeats, type Seat } from "@/features/plan/worker-seats";
import { money } from "@/features/subscription/plan-price";
import { useWorkerBilling } from "@/features/subscription/queries";
import { BASE_CURRENCY } from "@/lib/currency";
import { createClient } from "@/lib/supabase/client";
import { formatDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import type { WorkerStatus } from "../types";

type SeatInfo = {
  seat: Seat | null;
  declined: boolean;
  replaced: boolean;
  pendingAccount: boolean;
  /** Invited, but the invite can no longer be accepted: no seat until a new one. */
  expired: boolean;
  /** When the open invite stops being valid (37.4), for the owner's "until" line. */
  expiresAt: string | null;
};

/** Most records an owner's replaced invites are read for. */
const REPLACED_LIMIT = 500;

/** The owner's workers whose invite a newer one to the same e-mail replaced (27.1). */
function useReplacedWorkers(enabled: boolean) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["workers", user.id, "replaced-invites"],
    enabled,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await createClient()
        .from("worker_invites")
        .select("worker_id")
        .eq("owner_id", user.id)
        .not("replaced_at", "is", null)
        .order("replaced_at", { ascending: false })
        .limit(REPLACED_LIMIT);
      if (error) throw error;
      return new Set(data.map((row) => row.worker_id));
    },
  });
}

/** The owner's open invites: when each stops being valid (37.4). */
function useOpenInviteExpiry(enabled: boolean) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["workers", user.id, "open-invite-expiry"],
    enabled,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await createClient()
        .from("worker_invites")
        .select("worker_id, expires_at")
        .eq("owner_id", user.id)
        .is("accepted_at", null)
        .is("declined_at", null)
        .is("replaced_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(REPLACED_LIMIT);
      if (error) throw error;
      const out = new Map<string, string>();
      for (const row of data) if (!out.has(row.worker_id)) out.set(row.worker_id, row.expires_at);
      return out;
    },
  });
}

/**
 * Who pays for each of the owner's workers (step 22.5), from the same rows as
 * Settings → Subscription: one query for the whole company. Only the owner
 * in their own space has it; anybody else gets an empty map.
 */
export function useCompanySeats(): { seats: ReadonlyMap<string, SeatInfo>; price: string | null } {
  const { user, spaceId, worker } = useSession();
  const settings = useUserSettings();
  const format = useFormatSettings();
  const isOwner = !worker && spaceId === user.id;
  const query = useWorkerBilling(isOwner);
  const replacedQuery = useReplacedWorkers(isOwner);
  const expiryQuery = useOpenInviteExpiry(isOwner);
  const rates = useExchangeRates();
  return useMemo(() => {
    const out = new Map<string, SeatInfo>();
    if (!query.data) return { seats: out, price: null };
    const { terms, workers } = query.data;
    const counted = workers.filter(holdsSeat);
    const result = workerSeats(
      terms,
      counted.map((row) => ({ id: row.workerId, ownPlan: row.ownPlan })),
    );
    for (const row of workers) {
      out.set(row.workerId, {
        seat: result.seats.get(row.workerId) ?? null,
        declined: row.declined,
        replaced: row.status === "inactive" && Boolean(replacedQuery.data?.has(row.workerId)),
        pendingAccount: row.pendingAccount,
        expired: row.status === "invited" && !row.openInvite,
        expiresAt: row.status === "invited" ? (expiryQuery.data?.get(row.workerId) ?? null) : null,
      });
    }
    // The user's currency (manual or at the day's rate), else EUR.
    const local = terms.perWorker ? moneyIn(terms.perWorker, settings.currency, rates) : null;
    const price = terms.perWorker
      ? local
        ? money(local.amount, settings.currency, format)
        : money(terms.perWorker.EUR, BASE_CURRENCY, format)
      : null;
    return { seats: out, price };
  }, [query.data, replacedQuery.data, expiryQuery.data, settings.currency, format, rates]);
}

/**
 * A declined, replaced, expired or waiting invite, and (only with
 * WORKER_BILLING_VISIBLE) who pays for the seat: "has their own plan" /
 * "in the price" / "extra 290 Kč".
 */
export function SeatChip({
  workerId,
  status,
  seats,
}: {
  workerId: string;
  status: WorkerStatus;
  seats: ReturnType<typeof useCompanySeats>;
}) {
  const t = useTranslations("workers.company.seat");
  const { workerBilling } = useSession();
  const format = useFormatSettings();
  const info = seats.seats.get(workerId);
  if (!info) return null;
  if (info.declined) {
    return (
      <StatusPill tone="pink" data-testid="seat-chip">
        {t("declined")}
      </StatusPill>
    );
  }
  if (info.replaced) {
    return (
      <StatusPill tone="neutral" data-testid="seat-chip" data-seat="replaced">
        {t("replaced")}
      </StatusPill>
    );
  }
  if (info.expired) {
    return (
      <StatusPill tone="neutral" data-testid="seat-chip" data-seat="expired" title={workerBilling ? t("expiredHint") : t("expiredHintPlain")}>
        {t("expired")}
      </StatusPill>
    );
  }
  if (status === "inactive" || !info.seat) return null;
  return (
    <>
      {(info.pendingAccount || info.expiresAt) && (
        <StatusPill tone="violet" data-testid="invite-waiting">
          {info.expiresAt
            ? t("waitingUntil", { date: formatDate(new Date(info.expiresAt), format) })
            : t("waiting")}
        </StatusPill>
      )}
      {/* WORKER_BILLING_VISIBLE (28.1): who pays for the seat only once it is on. */}
      {workerBilling && <StatusPill
        tone={info.seat === "own" ? "green" : info.seat === "included" ? "teal" : "gold"}
        data-testid="seat-chip"
        data-seat={info.seat}
        title={info.seat === "extra" && seats.price && !salesLive() ? t("extraBeforeSalesHint") : undefined}
      >
        {info.seat === "own"
          ? t("own")
          : info.seat === "included"
            ? t("included")
            : !seats.price
              ? t("extraNoPrice")
              : salesLive()
                ? t("extra", { price: seats.price })
                : t("extraBeforeSales", { price: seats.price })}
      </StatusPill>}
    </>
  );
}
