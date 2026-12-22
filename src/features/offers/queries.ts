"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { invalidateFinance } from "@/features/finance/queries";
import { track } from "@/lib/analytics/client";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { createInvoiceFromOfferAction } from "./actions";
import { OfferError, offerErrorCode, unwrapOffer, type OfferErrorCode } from "./errors";
import {
  createOffer,
  deleteOfferDraft,
  fetchDealOffers,
  fetchOffer,
  newOfferVersion,
  saveOfferDraft,
  type OfferFrom,
} from "./ops";
import { offerProfileSchema, type OfferDraft, type OfferEmailInput, type OfferProfileInput } from "./schemas";
import {
  OFFER_LIST_COLUMNS,
  OFFER_PROFILE_COLUMNS,
  toOfferListRow,
  type OfferDisplayStatus,
  type OfferFilter,
  type OfferListRow,
  type OfferLocale,
  type OfferProfile,
  type OfferStatus,
} from "./types";

/**
 * Offers on the client. Everything lives under the pipeline's root key, so
 * whatever refreshes the pipeline (Grady's changes too) refreshes offers.
 */
export const offerKeys = {
  all: (userId: string) => ["pipeline", userId, "offers"] as const,
  deal: (userId: string, dealId: string) => ["pipeline", userId, "offers", "deal", dealId] as const,
  one: (userId: string, id: string) => ["pipeline", userId, "offers", "one", id] as const,
  badges: (userId: string, workspaceId: string) =>
    ["pipeline", userId, "offers", "badges", workspaceId] as const,
  list: (userId: string, workspaceId: string, args: OfferListArgs) =>
    ["pipeline", userId, "offers", "list", workspaceId, args] as const,
  profile: (userId: string, workspaceId: string) =>
    ["pipeline", userId, "offers", "profile", workspaceId] as const,
};

function useScope() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return { userId: user.id, workspaceId };
}

function useInvalidateOffers() {
  const { userId } = useScope();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: offerKeys.all(userId) });
}

export function useDealOffers(dealId: string | null) {
  const { userId } = useScope();
  return useQuery({
    queryKey: offerKeys.deal(userId, dealId ?? ""),
    queryFn: () => fetchDealOffers(clientOps(), dealId!),
    enabled: dealId !== null,
  });
}

export function useOffer(id: string) {
  const { userId } = useScope();
  return useQuery({
    queryKey: offerKeys.one(userId, id),
    queryFn: async () => {
      const offer = await fetchOffer(clientOps(), id);
      if (!offer) throw new OfferError("offerNotFound");
      return offer;
    },
    retry: (count, error) => offerErrorCode(error) !== "offerNotFound" && count < 2,
  });
}

export type OfferBadge = {
  offerId: string;
  status: OfferStatus;
  validUntil: string | null;
  superseded: boolean;
};

/** The latest offer of every deal of the space, for the small badge on the pipeline's cards. */
export function useOfferBadges() {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: offerKeys.badges(userId, workspaceId),
    queryFn: async (): Promise<Map<string, OfferBadge>> => {
      const { data, error } = await createClient().rpc("offer_badges", { _space: workspaceId });
      if (error) throw error;
      const out = new Map<string, OfferBadge>();
      for (const row of data ?? []) {
        out.set(row.deal_id, {
          offerId: row.offer_id,
          status: row.status as OfferStatus,
          validUntil: row.valid_until,
          superseded: row.superseded,
        });
      }
      return out;
    },
  });
}

export type OfferListArgs = { filter: OfferFilter; page: number; today: string };

/** Rows per page of Finance → Offers. */
export const OFFER_PAGE_SIZE = 20;

/** Every offer of the space with a filter of the status, paged in the database. */
export function useOfferList(args: OfferListArgs) {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: offerKeys.list(userId, workspaceId, args),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: (OfferListRow & { deal_title: string | null })[]; total: number }> => {
      let query = createClient()
        .from("offers")
        .select(`${OFFER_LIST_COLUMNS}, deal:deals!offers_deal_fkey(title)`, { count: "exact" })
        .eq("user_id", workspaceId);
      switch (args.filter) {
        case "draft":
        case "accepted":
        case "declined":
          query = query.eq("status", args.filter);
          break;
        case "sent":
        case "viewed":
          query = query
            .eq("status", args.filter)
            .is("superseded_by", null)
            .or(`valid_until.is.null,valid_until.gte.${args.today}`);
          break;
        case "expired":
          query = query.in("status", ["sent", "viewed"]).is("superseded_by", null).lt("valid_until", args.today);
          break;
      }
      const from = args.page * OFFER_PAGE_SIZE;
      const { data, error, count } = await query
        .order("updated_at", { ascending: false })
        .range(from, from + OFFER_PAGE_SIZE - 1);
      if (error) throw error;
      return {
        rows: (data ?? []).map((row) => {
          const deal = (row as { deal?: { title?: string } | null }).deal;
          return { ...toOfferListRow(row), deal_title: deal?.title ?? null };
        }),
        total: count ?? 0,
      };
    },
  });
}

export function useCreateOffer() {
  const { workspaceId } = useScope();
  const invalidate = useInvalidateOffers();
  return useMutation({
    mutationFn: (args: { dealId: string; locale: OfferLocale; from: OfferFrom }) =>
      createOffer(clientOps(), { workspaceId, dealId: args.dealId, locale: args.locale, from: args.from }),
    onSettled: () => void invalidate(),
  });
}

export function useSaveOfferDraft(id: string) {
  const { userId } = useScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (draft: OfferDraft) => saveOfferDraft(clientOps(), id, draft, "editor"),
    onSuccess: (offer) => {
      queryClient.setQueryData(offerKeys.one(userId, id), offer);
      void queryClient.invalidateQueries({ queryKey: offerKeys.deal(userId, offer.deal_id) });
      void queryClient.invalidateQueries({ queryKey: ["pipeline", userId, "offers", "badges"] });
    },
  });
}

export function useDeleteOfferDraft() {
  const invalidate = useInvalidateOffers();
  return useMutation({
    mutationFn: (id: string) => deleteOfferDraft(clientOps(), id),
    onSettled: () => void invalidate(),
  });
}

export function useNewOfferVersion() {
  const invalidate = useInvalidateOffers();
  return useMutation({
    mutationFn: (id: string) => newOfferVersion(clientOps(), id),
    onSettled: () => void invalidate(),
  });
}

export class OfferRequestError extends Error {
  constructor(readonly code: OfferErrorCode) {
    super(code);
  }
}

export function useSendOffer(id: string) {
  const invalidate = useInvalidateOffers();
  return useMutation({
    mutationFn: async (input: OfferEmailInput) => {
      const response = await fetch(`/api/offers/${id}/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: OfferErrorCode };
      if (!response.ok) throw new OfferError(body.error ?? "unknown");
    },
    onSettled: () => void invalidate(),
  });
}

export function useCreateInvoiceFromOffer() {
  const { userId } = useScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (offerId: string) => unwrapOffer(await createInvoiceFromOfferAction(offerId)),
    onSuccess: () => invalidateFinance(queryClient, userId),
  });
}

/** The look of the offers of the space; null before the owner saves it (the defaults apply). */
export function useOfferProfile() {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: offerKeys.profile(userId, workspaceId),
    queryFn: async (): Promise<OfferProfile | null> => {
      const { data, error } = await createClient()
        .from("offer_profiles")
        .select(OFFER_PROFILE_COLUMNS)
        .eq("user_id", workspaceId)
        .maybeSingle();
      if (error) throw error;
      return data as OfferProfile | null;
    },
  });
}

/** The owner saves the look (RLS: owner only); the next draft saved prints it. */
export function useSaveOfferProfile() {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: { input: OfferProfileInput; created: boolean }) => {
      const input = offerProfileSchema.parse(args.input);
      const { data, error } = await createClient()
        .from("offer_profiles")
        .upsert({ ...input, user_id: workspaceId }, { onConflict: "user_id" })
        .select(OFFER_PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      track("offer_profile_saved", { created: args.created, logo: input.show_logo });
      return data as OfferProfile;
    },
    onSuccess: (profile) => queryClient.setQueryData(offerKeys.profile(userId, workspaceId), profile),
  });
}

/** Display status filter values that exist as stored statuses. */
export function isStoredStatus(status: OfferDisplayStatus): status is OfferStatus {
  return status !== "expired" && status !== "superseded";
}
