"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2Icon, DownloadIcon, XCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { Input, Textarea } from "@/components/ui/input";
import type { InvoiceParty } from "@/features/invoices/types";
import { formatCalendarDate, formatDate, formatNumber, type FormatSettings } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buildOfferDocument, type OfferDocText } from "../document/model";
import { OfferPaper } from "../document/html";
import { offerAwaitsDecision } from "../logic";
import { computeOfferTotals } from "../totals";
import {
  OFFER_LIMITS,
  type OfferDiscount,
  type OfferLine,
  type OfferLocale,
  type OfferSnapshot,
  type OfferStatus,
  type OfferVatMode,
} from "../types";

/** What the client's page receives: only what the document prints and the state of the answer. */
export type PublicOfferData = {
  number: string | null;
  version: number;
  title: string;
  /** The day it was sent, in the company's zone. */
  createdOn: string;
  validUntil: string | null;
  currency: string;
  locale: OfferLocale;
  customer: InvoiceParty;
  items: OfferLine[];
  vatMode: OfferVatMode;
  discount: OfferDiscount | null;
  snapshot: OfferSnapshot;
  status: OfferStatus;
  superseded: boolean;
  decidedAt: string | null;
  decisionName: string | null;
};

type Problem = "invalid" | "tooFast" | "rateLimited" | "offerDecided" | "offerExpired" | "offerSuperseded" | "unknown";

const KNOWN: readonly Problem[] = ["invalid", "tooFast", "rateLimited", "offerDecided", "offerExpired", "offerSuperseded"];

/**
 * The client's page: the offer as a printed page on the left (on a phone
 * first), and on the right the optional items to tick, the total that
 * follows them, the PDF and the answer. Accept and Decline ask once more
 * before they go; the answer is final.
 */
export function PublicOfferView({
  token,
  offer,
  settings,
  today,
  renderedAt,
}: {
  token: string;
  offer: PublicOfferData;
  settings: FormatSettings;
  today: string;
  renderedAt: number;
}) {
  const t = useTranslations("offers.public");
  const tDoc = useTranslations("offers.document");
  const [items, setItems] = useState<OfferLine[]>(offer.items);
  const [status, setStatus] = useState<OfferStatus>(offer.status);
  const [decidedAt, setDecidedAt] = useState<string | null>(offer.decidedAt);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [confirming, setConfirming] = useState<"accept" | "decline" | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const waiting = offerAwaitsDecision(
    { status, valid_until: offer.validUntil, superseded_by: offer.superseded ? "superseded" : null },
    today,
  );
  const expired =
    !offer.superseded && (status === "sent" || status === "viewed") && offer.validUntil !== null && offer.validUntil < today;

  // Tell the company the offer was opened: a script after the page is drawn, never a link checker.
  useEffect(() => {
    void fetch(`/api/offers/public/${encodeURIComponent(token)}/view`, { method: "POST" }).catch(() => undefined);
  }, [token]);

  const doc = useMemo(() => {
    const text: OfferDocText = (key, values) => tDoc(key as never, values as never);
    return buildOfferDocument(
      {
        number: offer.number,
        version: offer.version,
        title: offer.title,
        createdOn: offer.createdOn,
        validUntil: offer.validUntil,
        currency: offer.currency,
        locale: offer.locale,
        customer: offer.customer,
        items,
        vatMode: offer.vatMode,
        discount: offer.discount,
        snapshot: offer.snapshot,
        logo: offer.snapshot.logo_url ?? null,
      },
      text,
      settings,
    );
  }, [items, offer, settings, tDoc]);

  const totals = computeOfferTotals(items, offer.vatMode, offer.discount?.type ?? null, offer.discount?.value ?? null);
  const optional = items.filter((line): line is Extract<OfferLine, { kind: "item" }> => line.kind === "item" && line.optional);
  const money = (value: number) =>
    formatNumber(value, { style: "currency", currency: offer.currency, decimals: 2 }, settings);

  function toggle(id: string, selected: boolean) {
    setItems((current) =>
      current.map((line) => (line.kind === "item" && line.id === id ? { ...line, selected } : line)),
    );
  }

  async function decide(decision: "accept" | "decline") {
    setSending(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/offers/public/${encodeURIComponent(token)}/decide`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision,
          selected: optional.filter((line) => line.selected).map((line) => line.id),
          name,
          message,
          website,
          renderedAt,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { status?: OfferStatus; problem?: string };
      if (!response.ok || !body.status) {
        const code = KNOWN.find((known) => known === body.problem) ?? "unknown";
        setProblem(code);
        return;
      }
      setStatus(body.status);
      setDecidedAt(new Date().toISOString());
      setConfirming(null);
    } catch {
      setProblem("unknown");
    } finally {
      setSending(false);
    }
  }

  const company = offer.snapshot.supplier?.name ?? "";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))] md:px-8">
      <header className="flex min-h-14 items-center gap-3">
        <span className="truncate text-base font-semibold text-ink">{company}</span>
      </header>
      <main className="grid flex-1 gap-6 py-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <OfferPaper doc={doc} label={t("paperLabel")} className="max-w-[820px]" />
        <aside className="flex flex-col gap-5 rounded-3xl border border-line bg-surface p-5 lg:sticky lg:top-6">
          <div className="flex flex-col gap-1">
            <p className="micro-label">{t("total")}</p>
            <p className="text-2xl font-semibold text-ink tabular-nums" data-testid="offer-public-total">
              {money(totals.total)}
            </p>
            {offer.vatMode === "vat" && (
              <p className="text-xs text-ink-muted">{t("withoutVat", { amount: money(totals.subtotal) })}</p>
            )}
            {offer.validUntil && (
              <p className="text-xs text-ink-muted">
                {t("validUntil", { date: formatCalendarDate(offer.validUntil, settings) })}
              </p>
            )}
          </div>

          {optional.length > 0 && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-semibold text-ink">{t("optionalTitle")}</legend>
              {optional.map((line) => (
                <label key={line.id} className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink-soft">
                  <Checkbox
                    checked={line.selected}
                    disabled={!waiting || sending}
                    onCheckedChange={(checked) => toggle(line.id, checked === true)}
                    className="mt-0.5"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-ink">{line.name}</span>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {money(computeOfferTotals([{ ...line, optional: false }], "none", null, null).total)}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <a
            href={`/api/offers/public/${encodeURIComponent(token)}/pdf`}
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl text-sm font-medium text-violet outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            data-testid="offer-public-pdf"
          >
            <DownloadIcon aria-hidden className="size-4" />
            {t("downloadPdf")}
          </a>

          <Outcome
            status={status}
            decidedAt={decidedAt}
            superseded={offer.superseded}
            expired={expired}
            settings={settings}
          />

          {waiting && (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (confirming) void decide(confirming);
              }}
            >
              <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
                {t("name")}
                <Input
                  value={name}
                  maxLength={OFFER_LIMITS.decisionName}
                  autoComplete="name"
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
                {t("message")}
                <Textarea
                  value={message}
                  rows={3}
                  maxLength={OFFER_LIMITS.decisionMessage}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
              {/* A field people never see; anything in it is a bot. */}
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="offer-website">{t("honeypot")}</label>
                <input
                  id="offer-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </div>
              {problem && <FormAlert>{t(`problems.${problem}`)}</FormAlert>}
              {confirming ? (
                <div className="flex flex-col gap-2 rounded-2xl border border-line-strong p-3">
                  <p className="text-sm text-ink">
                    {confirming === "accept"
                      ? t("confirmAccept", { amount: money(totals.total) })
                      : t("confirmDecline")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={sending} data-testid="offer-public-confirm">
                      {confirming === "accept" ? t("acceptNow") : t("declineNow")}
                    </Button>
                    <Button type="button" variant="ghost" disabled={sending} onClick={() => setConfirming(null)}>
                      {t("back")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => setConfirming("accept")} data-testid="offer-public-accept">
                    <CheckCircle2Icon aria-hidden />
                    {t("accept")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirming("decline")}
                    data-testid="offer-public-decline"
                  >
                    <XCircleIcon aria-hidden />
                    {t("decline")}
                  </Button>
                </div>
              )}
            </form>
          )}
        </aside>
      </main>
    </div>
  );
}

function Outcome({
  status,
  decidedAt,
  superseded,
  expired,
  settings,
}: {
  status: OfferStatus;
  decidedAt: string | null;
  superseded: boolean;
  expired: boolean;
  settings: FormatSettings;
}) {
  const t = useTranslations("offers.public");
  const date = decidedAt ? formatDate(new Date(decidedAt), settings) : null;
  let text: string | null = null;
  let tone: "green" | "pink" | "muted" = "muted";
  if (status === "accepted") {
    text = date ? t("acceptedOn", { date }) : t("accepted");
    tone = "green";
  } else if (status === "declined") {
    text = date ? t("declinedOn", { date }) : t("declined");
    tone = "pink";
  } else if (superseded) {
    text = t("superseded");
  } else if (expired) {
    text = t("expired");
  }
  if (!text) return null;
  return (
    <p
      role="status"
      data-testid="offer-public-outcome"
      className={cn(
        "rounded-2xl border px-3 py-2 text-sm",
        tone === "green" && "border-green/40 bg-green/10 text-ink",
        tone === "pink" && "border-pink/40 bg-pink/10 text-ink",
        tone === "muted" && "border-line text-ink-soft",
      )}
    >
      {text}
    </p>
  );
}
