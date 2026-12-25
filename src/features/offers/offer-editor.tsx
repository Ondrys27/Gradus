"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  CopyPlusIcon,
  DownloadIcon,
  FileTextIcon,
  ListPlusIcon,
  PlusIcon,
  ReceiptTextIcon,
  SendIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CurrencyPicker } from "@/components/ui/currency-picker";
import { DatePicker } from "@/components/ui/date-picker";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { MoreMenu, MoreMenuItem } from "@/components/ui/more-menu";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { Segmented } from "@/features/finance/segmented";
import { SimpleSelect } from "@/features/invoices/simple-select";
import { invoicePath } from "@/features/invoices/types";
import { contactLabel } from "@/features/pipeline/board-logic";
import { useDealContacts } from "@/features/pipeline/queries";
import { readNumber } from "@/features/price-lists/logic";
import { formatDate, formatNumber, todayIsoDate } from "@/lib/format";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { OfferPaper } from "./document/html";
import { useOfferDocument } from "./document/use-document";
import {
  defaultRate,
  moveLine,
  parseDraft,
  partyFields,
  stateFromOffer,
  toDraft,
  type EditorState,
  type PartyField,
} from "./editor-state";
import { OfferError, offerErrorCode } from "./errors";
import {
  customerFromContact,
  emptyGroup,
  emptyItem,
  groupSubtotals,
  itemFromPriceItem,
  offerDisplayStatus,
  offerNumberLabel,
  priceChanged,
  roundMoney,
} from "./logic";
import { OfferStatusPill } from "./offer-status-pill";
import { PricePicker } from "./price-picker";
import {
  useCreateInvoiceFromOffer,
  useDeleteOfferDraft,
  useNewOfferVersion,
  useOffer,
  useSaveOfferDraft,
} from "./queries";
import { saveOfferDraft } from "./ops";
import { compactParty } from "./schemas";
import { SendOfferDialog } from "./send-offer-dialog";
import { computeOfferTotals, offerLine } from "./totals";
import { OFFER_LIMITS, OFFER_SETTINGS_PATH, offerPath, type OfferItem, type OfferLine, type OfferRow } from "./types";

const SAVE_DELAY_MS = 700;

function dealPath(dealId: string) {
  return `/app/pipeline?deal=${encodeURIComponent(dealId)}`;
}

/** The page of one offer: a draft is edited with a live preview, a sent one is read with its actions. */
export function OfferEditorPage({ id }: { id: string }) {
  const t = useTranslations("offers.editor");
  const tFailure = useTranslations("offers.errors");
  const offer = useOffer(id);
  if (offer.isPending) {
    return (
      <div className="flex flex-col gap-6" data-route-loading="">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-[60dvh] w-full" />
      </div>
    );
  }
  if (offer.isError) {
    return (
      <div className="flex flex-col items-start gap-4">
        <FormAlert>{tFailure(offerErrorCode(offer.error))}</FormAlert>
        <Link href="/app/pipeline" className="text-sm text-violet hover:underline">
          {t("backToPipeline")}
        </Link>
      </div>
    );
  }
  return <OfferScreen key={`${offer.data.id}:${offer.data.status}`} offer={offer.data} />;
}

type Pane = "form" | "preview";

function OfferScreen({ offer }: { offer: OfferRow }) {
  const t = useTranslations("offers.editor");
  const tFailure = useTranslations("offers.errors");
  const router = useRouter();
  const settings = useFormatSettings();
  const today = todayIsoDate(settings);
  const workspace = useWorkspace();
  const canEdit = useCan("pipeline", "update") && !workspace.readOnly;
  const canSend = useCan("invoices", "issue") && !workspace.readOnly;
  const owner = workspace.role === "owner";
  const draft = offer.status === "draft";
  const editable = draft && canEdit;
  // The first version with a number stays (the series has no gaps); the database refuses it too.
  const deletable = editable && !(offer.number && offer.id === offer.root_id);

  const [state, setState] = useState<EditorState>(() => stateFromOffer(offer));
  const [pane, setPane] = useState<Pane>("form");
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sentNote, setSentNote] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const save = useSaveOfferDraft(offer.id);
  const remove = useDeleteOfferDraft();
  const version = useNewOfferVersion();
  const invoice = useCreateInvoiceFromOffer();

  const vat = offer.vat_mode === "vat";
  const country = offer.snapshot.supplier?.country;
  const status = offerDisplayStatus(offer, today);

  // Saving: a short pause after the last change, one request at a time.
  const dirty = useRef(false);
  const latest = useRef(state);
  latest.current = state;
  const saveAsync = save.mutateAsync;
  const inFlight = useRef<Promise<unknown> | null>(null);
  const flush = useCallback(async (): Promise<void> => {
    // One request at a time: a change made while one is on its way waits for it.
    if (inFlight.current) await inFlight.current.catch(() => undefined);
    if (!dirty.current) return;
    let draft;
    try {
      draft = parseDraft(latest.current);
    } catch {
      // Something typed is not valid yet (an e-mail half written): it waits, and says so.
      setInvalid(true);
      throw new OfferError("invalid");
    }
    setInvalid(false);
    dirty.current = false;
    const request = saveAsync(draft);
    inFlight.current = request;
    try {
      await request;
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
  }, [saveAsync]);
  useEffect(() => {
    if (!editable || !dirty.current) return;
    const timer = window.setTimeout(() => void flush().catch(() => undefined), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [state, editable, flush]);
  // Leaving the page with a change not yet saved saves it on the way out.
  useEffect(
    () => () => {
      if (!dirty.current) return;
      dirty.current = false;
      try {
        void saveOfferDraft(clientOps(), offer.id, parseDraft(latest.current), "editor").catch(() => undefined);
      } catch {
        // What the schema refuses stays unsaved, as it would on the page.
      }
    },
    [offer.id],
  );

  const update = (patch: Partial<EditorState>) => {
    dirty.current = true;
    setState((current) => ({ ...current, ...patch }));
  };
  const setItems = (change: (items: OfferLine[]) => OfferLine[]) => {
    dirty.current = true;
    setState((current) => ({ ...current, items: change(current.items) }));
  };
  const patchItem = (id: string, patch: Partial<OfferItem>) =>
    setItems((items) => items.map((line) => (line.id === id && line.kind === "item" ? { ...line, ...patch } : line)));

  const discount = state.discount;
  const totals = computeOfferTotals(state.items, offer.vat_mode, discount?.type ?? null, discount?.value ?? null);
  const money = (value: number) =>
    formatNumber(value, { style: "currency", currency: state.currency, decimals: 2 }, settings);

  const previewInput = useMemo(
    () => ({
      number: offer.number,
      version: offer.version,
      title: state.title,
      createdOn: today,
      validUntil: state.validUntil,
      currency: state.currency,
      locale: state.locale,
      customer: compactParty(toDraft(state).customer),
      items: state.items,
      vatMode: offer.vat_mode,
      discount: state.discount,
      snapshot: offer.snapshot,
      logo: offer.snapshot.logo_url ?? null,
    }),
    [offer, state, today],
  );
  const doc = useOfferDocument(previewInput);

  async function downloadPdf() {
    try {
      await flush();
    } catch {
      return;
    }
    window.location.href = `/api/offers/${offer.id}/pdf`;
  }

  async function openSend() {
    try {
      await flush();
      setSending(true);
    } catch {
      // The save's error is shown under the header.
    }
  }

  async function changeSent() {
    const next = await version.mutateAsync(offer.id);
    router.push(offerPath(next.id));
  }

  const numberLabel = offerNumberLabel(offer, t("draftNumber"));
  const header = (
    <PageHeader
      eyebrow={t("eyebrow")}
      title={numberLabel}
      description={
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <OfferStatusPill status={status} />
          {editable && (
            <span className="text-ink-muted" aria-live="polite">
              {save.isPending ? t("saving") : save.isError ? "" : t("savedAuto")}
            </span>
          )}
          <Link href={dealPath(offer.deal_id)} className="inline-flex items-center gap-1 text-violet hover:underline">
            <ArrowLeftIcon aria-hidden className="size-3.5" />
            {t("backToDeal")}
          </Link>
        </span>
      }
      actions={
        <>
          {canSend && (draft || status === "sent" || status === "viewed") && (
            <Button
              type="button"
              onClick={() => void openSend()}
              data-testid="offer-send"
              disabled={!state.items.some((line) => line.kind === "item")}
            >
              <SendIcon aria-hidden />
              {draft ? t("send") : t("sendAgain")}
            </Button>
          )}
          <MoreMenu label={t("more")}>
            <MoreMenuItem
              label={t("downloadPdf")}
              icon={<DownloadIcon aria-hidden />}
              onSelect={() => void downloadPdf()}
            />
            {!draft && canEdit && (
              <MoreMenuItem
                label={t("newVersion")}
                icon={<CopyPlusIcon aria-hidden />}
                onSelect={() => void changeSent().catch(() => undefined)}
              />
            )}
            {!draft && canSend && (
              <MoreMenuItem
                label={t("toInvoice")}
                icon={<ReceiptTextIcon aria-hidden />}
                onSelect={() =>
                  invoice.mutate(offer.id, { onSuccess: (invoiceId) => router.push(invoicePath(invoiceId)) })
                }
              />
            )}
            {owner && (
              <MoreMenuItem
                label={t("settings")}
                icon={<SettingsIcon aria-hidden />}
                href={OFFER_SETTINGS_PATH}
              />
            )}
            {deletable && (
              <MoreMenuItem
                label={t("deleteDraft")}
                icon={<Trash2Icon aria-hidden />}
                onSelect={() => setConfirmDelete(true)}
              />
            )}
          </MoreMenu>
        </>
      }
    />
  );

  const failures = [save, version, invoice].filter((mutation) => mutation.isError);

  return (
    <div className="flex flex-col gap-6" data-testid="offer-editor">
      {header}
      {failures.map((mutation, index) => (
        <FormAlert key={index}>{tFailure(offerErrorCode(mutation.error))}</FormAlert>
      ))}
      {invalid && <FormAlert>{tFailure("invalid")}</FormAlert>}
      {sentNote && <p className="text-sm text-green" role="status">{t("sentNote")}</p>}
      {!draft && <SentSummary offer={offer} status={status} />}

      <div className="md:hidden">
        <Segmented
          label={t("panes")}
          value={pane}
          options={[
            { value: "form", label: t(editable ? "paneForm" : "paneDetails") },
            { value: "preview", label: t("panePreview") },
          ]}
          onChange={setPane}
        />
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className={cn("flex min-w-0 flex-col gap-6", pane === "preview" && "max-md:hidden")}>
          {editable ? (
            <>
              <ClientFields
                dealId={offer.deal_id}
                state={state}
                onChange={update}
                validUntil={state.validUntil}
              />
              <section className="flex flex-col gap-3" aria-labelledby="offer-items-heading">
                <h2 id="offer-items-heading" className="text-base font-semibold text-ink">
                  {t("items")}
                </h2>
                <Lines
                  lines={state.items}
                  vat={vat}
                  currency={state.currency}
                  onPatch={patchItem}
                  onRename={(id, name) =>
                    setItems((items) => items.map((line) => (line.id === id ? { ...line, name } : line)))
                  }
                  onMove={(id, step) => setItems((items) => moveLine(items, id, step))}
                  onRemove={(id) => setItems((items) => items.filter((line) => line.id !== id))}
                />
                {state.items.length < OFFER_LIMITS.lines && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setPicking(true)} data-testid="offer-add-from-list">
                      <ListPlusIcon aria-hidden />
                      {t("addFromList")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      data-testid="offer-add-custom"
                      onClick={() =>
                        setItems((items) => [...items, { ...emptyItem(), vat_rate: defaultRate(vat, country) }])
                      }
                    >
                      <PlusIcon aria-hidden />
                      {t("addCustom")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      data-testid="offer-add-group"
                      onClick={() => setItems((items) => [...items, emptyGroup()])}
                    >
                      <FileTextIcon aria-hidden />
                      {t("addGroup")}
                    </Button>
                  </div>
                )}
              </section>
              <DiscountAndTotals
                discount={state.discount}
                onDiscount={(next) => update({ discount: next })}
                totals={totals}
                vat={vat}
                money={money}
                currency={state.currency}
              />
            </>
          ) : (
            <ReadOnlyLines offer={offer} money={money} />
          )}
        </div>
        <div className={cn("min-w-0", pane === "form" && "max-md:hidden")}>
          <div className="md:sticky md:top-4">
            {doc && <OfferPaper doc={doc} label={t("previewLabel")} />}
          </div>
        </div>
      </div>

      <PricePicker
        open={picking}
        onOpenChange={setPicking}
        currency={state.currency}
        empty={!state.items.some((line) => line.kind === "item")}
        onPick={(items, list) => {
          const lines = items.map((item) =>
            itemFromPriceItem(item, { vat, defaultRate: defaultRate(vat, country) }),
          );
          dirty.current = true;
          setState((current) => ({
            ...current,
            currency: current.items.some((line) => line.kind === "item") ? current.currency : list.currency,
            items: [...current.items, ...lines].slice(0, OFFER_LIMITS.lines),
          }));
        }}
      />
      {sending && (
        <SendOfferDialog
          open={sending}
          onOpenChange={setSending}
          offer={{ ...offer, ...toDraftView(state) }}
          onSent={() => {
            setSending(false);
            setSentNote(true);
          }}
        />
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("deleteTitle")}
        description={t("deleteText")}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("cancel")}
        closeLabel={t("close")}
        pending={remove.isPending}
        error={remove.isError ? tFailure(offerErrorCode(remove.error)) : null}
        onConfirm={() =>
          remove.mutate(offer.id, { onSuccess: () => router.push(dealPath(offer.deal_id)) })
        }
      />
    </div>
  );
}

/** The parts of the editor's state the send dialog needs (the client's e-mail, the title). */
function toDraftView(state: EditorState): Pick<OfferRow, "title" | "customer"> {
  const draft = toDraft(state);
  return { title: draft.title, customer: compactParty(draft.customer) };
}

function SentSummary({ offer, status }: { offer: OfferRow; status: ReturnType<typeof offerDisplayStatus> }) {
  const t = useTranslations("offers.editor");
  const settings = useFormatSettings();
  const date = (value: string | null) => (value ? formatNumberDate(value, settings) : null);
  const lines: string[] = [];
  if (offer.sent_at) lines.push(t("sentOn", { date: date(offer.last_sent_at ?? offer.sent_at)! }));
  if (offer.viewed_at) lines.push(t("viewedOn", { date: date(offer.viewed_at)!, count: offer.view_count }));
  if (offer.decided_at) {
    lines.push(
      t(offer.status === "accepted" ? "acceptedBy" : "declinedBy", {
        date: date(offer.decided_at)!,
        name: offer.decision_name ?? t("theClient"),
      }),
    );
  }
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4 text-sm text-ink-soft" data-testid="offer-sent-summary">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {offer.decision_message && (
        <blockquote className="mt-1 border-l-2 border-line-strong pl-3 whitespace-pre-wrap text-ink">
          {offer.decision_message}
        </blockquote>
      )}
      {status !== "accepted" && status !== "declined" && <p className="text-ink-muted">{t("sentLocked")}</p>}
    </div>
  );
}

function formatNumberDate(value: string, settings: ReturnType<typeof useFormatSettings>): string {
  return formatDate(new Date(value), settings);
}

function ClientFields({
  dealId,
  state,
  onChange,
  validUntil,
}: {
  dealId: string;
  state: EditorState;
  onChange: (patch: Partial<EditorState>) => void;
  validUntil: string | null;
}) {
  const t = useTranslations("offers.editor");
  const links = useDealContacts(dealId);
  const contacts = (links.data ?? []).flatMap((link) =>
    link.contact ? [{ value: link.contact_id, label: contactLabel(link.contact) }] : [],
  );
  const field = (key: PartyField, label: string, extra: { type?: string; inputMode?: "email" } = {}) => (
    <FormField id={`offer-customer-${key}`} label={label}>
      <Input
        id={`offer-customer-${key}`}
        value={state.customer[key]}
        type={extra.type}
        maxLength={key === "name" || key === "street" ? 200 : key === "email" ? 254 : 100}
        onChange={(event) => onChange({ customer: { ...state.customer, [key]: event.target.value } })}
      />
    </FormField>
  );

  async function pickContact(id: string) {
    const { data } = await createClient()
      .from("contacts")
      .select("company_name, first_name, last_name, company_reg_no, vat_no, address, city, postal_code, country_code, email")
      .eq("id", id)
      .maybeSingle();
    onChange({ contactId: id, customer: partyFields(customerFromContact(data)) });
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="offer-client-heading">
      <h2 id="offer-client-heading" className="text-base font-semibold text-ink">
        {t("client")}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="offer-title" label={t("title")}>
          <Input
            id="offer-title"
            value={state.title}
            maxLength={OFFER_LIMITS.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </FormField>
        <FormField id="offer-valid-until" label={t("validUntil")}>
          <DatePicker id="offer-valid-until" value={validUntil} onValueChange={(value) => onChange({ validUntil: value })} />
        </FormField>
        {contacts.length > 0 && (
          <FormField id="offer-contact" label={t("fromContact")}>
            <SimpleSelect
              id="offer-contact"
              value={state.contactId ?? ""}
              options={[{ value: "", label: t("noContact") }, ...contacts]}
              onChange={(value) => (value ? void pickContact(value) : onChange({ contactId: null }))}
            />
          </FormField>
        )}
        {field("name", t("customerName"))}
        {field("email", t("customerEmail"), { type: "email" })}
        {field("company_reg_no", t("companyRegNo"))}
        {field("vat_no", t("vatNo"))}
        {field("street", t("street"))}
        {field("city", t("city"))}
        {field("postal_code", t("postalCode"))}
        <FormField id="offer-currency" label={t("currency")}>
          <CurrencyPicker id="offer-currency" value={state.currency} onChange={(currency) => onChange({ currency })} />
        </FormField>
        <FormField id="offer-locale" label={t("language")}>
          <SimpleSelect
            id="offer-locale"
            value={state.locale}
            options={[
              { value: "cs", label: t("languages.cs") },
              { value: "en", label: t("languages.en") },
            ]}
            onChange={(value) => onChange({ locale: value === "en" ? "en" : "cs" })}
          />
        </FormField>
      </div>
    </section>
  );
}

/** A number typed the way people write it ("1 200,50", "12,5k"); kept as typed until the field is left. */
function NumberField({
  id,
  value,
  label,
  decimals,
  onChange,
  suffix,
  className,
}: {
  id: string;
  value: number;
  label: string;
  decimals: number;
  onChange: (value: number) => void;
  suffix?: ReactNode;
  className?: string;
}) {
  const settings = useFormatSettings();
  const decimal = formatNumber(1.5, { decimals: 1 }, settings).includes(",") ? "," : ".";
  const shown = (number: number) => {
    let places = 0;
    while (places < decimals && Math.abs(number * 10 ** places - Math.round(number * 10 ** places)) > 1e-9) places += 1;
    return formatNumber(number, { decimals: places }, settings);
  };
  const [text, setText] = useState(() => shown(value));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!focused) setText(shown(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reformat only when the value changes from outside
  }, [value, focused]);
  return (
    <span className={cn("relative flex items-center", className)}>
      <Input
        id={id}
        value={text}
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        className={cn("text-right tabular-nums", suffix ? "pr-9" : undefined)}
        onFocus={() => setFocused(true)}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          setFocused(false);
          const read = readNumber(text, decimal);
          if (read === null || read < 0) {
            setInvalid(text.trim() !== "");
            setText(shown(value));
            if (text.trim() === "") onChange(0);
            return;
          }
          setInvalid(false);
          const factor = 10 ** decimals;
          onChange(Math.round(read * factor) / factor);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-3 text-xs text-ink-muted">{suffix}</span>}
    </span>
  );
}

function Lines({
  lines,
  vat,
  currency,
  onPatch,
  onRename,
  onMove,
  onRemove,
}: {
  lines: OfferLine[];
  vat: boolean;
  currency: string;
  onPatch: (id: string, patch: Partial<OfferItem>) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, step: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations("offers.editor");
  const settings = useFormatSettings();
  const money = (value: number) => formatNumber(value, { style: "currency", currency, decimals: 2 }, settings);
  const sums = groupSubtotals(lines);
  if (!lines.length) {
    return <p className="rounded-2xl border border-dashed border-line p-5 text-sm text-ink-muted">{t("noItems")}</p>;
  }
  return (
    <ol className="flex flex-col gap-3" data-testid="offer-lines">
      {lines.map((line, index) => {
        const order = (
          <span className="flex shrink-0 items-center">
            <Button type="button" variant="ghost" size="icon-xs" disabled={index === 0} onClick={() => onMove(line.id, -1)} aria-label={t("moveUp")} title={t("moveUp")}>
              <ArrowUpIcon aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" disabled={index === lines.length - 1} onClick={() => onMove(line.id, 1)} aria-label={t("moveDown")} title={t("moveDown")}>
              <ArrowDownIcon aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" onClick={() => onRemove(line.id)} aria-label={t("removeLine")} title={t("removeLine")}>
              <Trash2Icon aria-hidden />
            </Button>
          </span>
        );
        if (line.kind === "group") {
          const sum = sums.get(line.id);
          return (
            <li key={line.id} className="flex items-center gap-2 rounded-2xl bg-surface-hover px-3 py-2" data-testid="offer-group">
              <Input
                value={line.name}
                placeholder={t("groupPlaceholder")}
                aria-label={t("groupName")}
                maxLength={OFFER_LIMITS.itemName}
                className="font-semibold"
                onChange={(event) => onRename(line.id, event.target.value)}
              />
              {sum !== undefined && <span className="shrink-0 text-sm text-ink-soft tabular-nums">{money(sum)}</span>}
              {order}
            </li>
          );
        }
        const { net } = offerLine(line);
        const changed = priceChanged(line);
        return (
          <li key={line.id} className="flex flex-col gap-3 rounded-2xl border border-line p-3" data-testid="offer-item">
            <div className="flex items-center gap-2">
              <Input
                value={line.name}
                placeholder={t("itemPlaceholder")}
                aria-label={t("itemName")}
                maxLength={OFFER_LIMITS.itemName}
                onChange={(event) => onRename(line.id, event.target.value)}
              />
              {order}
            </div>
            <Input
              value={line.description ?? ""}
              placeholder={t("descriptionPlaceholder")}
              aria-label={t("description")}
              maxLength={OFFER_LIMITS.description}
              className="text-sm"
              onChange={(event) => onPatch(line.id, { description: event.target.value || null })}
            />
            <div className={cn("grid grid-cols-2 gap-3", vat ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
              <label className="flex flex-col gap-1 text-xs text-ink-muted">
                {t("quantity")}
                <NumberField id={`q-${line.id}`} value={line.quantity} label={t("quantity")} decimals={3} onChange={(quantity) => onPatch(line.id, { quantity: Math.min(quantity, OFFER_LIMITS.quantity) })} />
              </label>
              <label className="flex flex-col gap-1 text-xs text-ink-muted">
                {t("unit")}
                <Input value={line.unit} maxLength={OFFER_LIMITS.unit} aria-label={t("unit")} onChange={(event) => onPatch(line.id, { unit: event.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-xs text-ink-muted">
                <span className="flex items-center gap-1">
                  {t("unitPrice")}
                  {changed && line.source && (
                    <span
                      className="rounded-full bg-gold/15 px-1.5 text-[10px] font-semibold text-gold"
                      title={t("changedPriceHint", { price: money(roundMoney(line.source.price)) })}
                      data-testid="offer-price-changed"
                    >
                      {t("changedPrice")}
                    </span>
                  )}
                </span>
                <NumberField id={`p-${line.id}`} value={line.unit_price} label={t("unitPrice")} decimals={2} onChange={(unit_price) => onPatch(line.id, { unit_price: Math.min(unit_price, OFFER_LIMITS.price) })} />
              </label>
              <div className="flex flex-col gap-1 text-xs text-ink-muted">
                <span>{t("discount")}</span>
                <span className="flex gap-1">
                  <NumberField
                    id={`d-${line.id}`}
                    value={line.discount?.value ?? 0}
                    label={t("discount")}
                    decimals={2}
                    className="flex-1"
                    onChange={(value) =>
                      onPatch(line.id, {
                        discount: value > 0 ? { type: line.discount?.type ?? "percent", value: line.discount?.type === "amount" ? value : Math.min(value, 100) } : null,
                      })
                    }
                  />
                  <DiscountKind
                    value={line.discount?.type ?? "percent"}
                    currency={currency}
                    onChange={(type) =>
                      onPatch(line.id, { discount: line.discount ? { type, value: type === "percent" ? Math.min(line.discount.value, 100) : line.discount.value } : null })
                    }
                  />
                </span>
              </div>
              {vat && (
                <label className="flex flex-col gap-1 text-xs text-ink-muted">
                  {t("vatRate")}
                  <NumberField id={`v-${line.id}`} value={line.vat_rate} label={t("vatRate")} decimals={2} suffix="%" onChange={(vat_rate) => onPatch(line.id, { vat_rate: Math.min(vat_rate, 100) })} />
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-soft">
                <Checkbox
                  checked={line.optional}
                  onCheckedChange={(checked) => onPatch(line.id, { optional: checked === true, selected: false })}
                />
                {t("optional")}
              </label>
              <span className={cn("text-sm font-semibold tabular-nums", line.optional ? "text-ink-muted" : "text-ink")}>
                {line.optional ? t("optionalTotal", { amount: money(net) }) : money(net)}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function DiscountKind({
  value,
  currency,
  onChange,
}: {
  value: "percent" | "amount";
  currency: string;
  onChange: (value: "percent" | "amount") => void;
}) {
  const t = useTranslations("offers.editor");
  return (
    <span role="group" aria-label={t("discountKind")} className="flex shrink-0 overflow-hidden rounded-xl border border-line">
      {(["percent", "amount"] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
          className={cn(
            "min-h-11 min-w-10 cursor-pointer px-2 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 mouse:min-h-9",
            value === kind ? "bg-violet/15 font-semibold text-violet" : "text-ink-muted hover:text-ink",
          )}
        >
          {kind === "percent" ? "%" : currency}
        </button>
      ))}
    </span>
  );
}

function DiscountAndTotals({
  discount,
  onDiscount,
  totals,
  vat,
  money,
  currency,
}: {
  discount: EditorState["discount"];
  onDiscount: (next: EditorState["discount"]) => void;
  totals: ReturnType<typeof computeOfferTotals>;
  vat: boolean;
  money: (value: number) => string;
  currency: string;
}) {
  const t = useTranslations("offers.editor");
  const settings = useFormatSettings();
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line p-4" aria-labelledby="offer-totals-heading">
      <h2 id="offer-totals-heading" className="text-base font-semibold text-ink">
        {t("totals")}
      </h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          {t("offerDiscount")}
          <NumberField
            id="offer-discount"
            value={discount?.value ?? 0}
            label={t("offerDiscount")}
            decimals={2}
            className="w-32"
            onChange={(value) =>
              onDiscount(value > 0 ? { type: discount?.type ?? "percent", value: discount?.type === "amount" ? value : Math.min(value, 100) } : null)
            }
          />
        </label>
        <DiscountKind
          value={discount?.type ?? "percent"}
          currency={currency}
          onChange={(type) => onDiscount(discount ? { type, value: type === "percent" ? Math.min(discount.value, 100) : discount.value } : null)}
        />
      </div>
      <dl className="flex flex-col gap-1.5 text-sm" data-testid="offer-totals">
        <Row label={t("itemsTotal")} value={money(totals.itemsTotal)} />
        {totals.discount > 0 && <Row label={t("offerDiscount")} value={`−${money(totals.discount)}`} />}
        {vat && <Row label={t("subtotal")} value={money(totals.subtotal)} />}
        {vat &&
          totals.vatLines
            .filter((line) => line.rate > 0)
            .map((line) => (
              <Row
                key={line.rate}
                label={t("vatAt", { rate: formatNumber(line.rate, { decimals: Number.isInteger(line.rate) ? 0 : 2 }, settings) })}
                value={money(line.vat)}
              />
            ))}
        <Row label={vat ? t("totalWithVat") : t("total")} value={money(totals.total)} strong />
      </dl>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", strong && "border-t border-line pt-2 text-base font-semibold text-ink")}>
      <dt className={strong ? undefined : "text-ink-soft"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/** A sent offer as a list (on a phone the preview is a tap away). */
function ReadOnlyLines({ offer, money }: { offer: OfferRow; money: (value: number) => string }) {
  const t = useTranslations("offers.editor");
  return (
    <section className="flex flex-col gap-3" aria-labelledby="offer-items-heading">
      <h2 id="offer-items-heading" className="text-base font-semibold text-ink">
        {t("items")}
      </h2>
      <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
        {offer.items.map((line) =>
          line.kind === "group" ? (
            <li key={line.id} className="bg-surface-hover px-4 py-2 text-sm font-semibold text-ink">
              {line.name}
            </li>
          ) : (
            <li key={line.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="min-w-0">
                <span className="text-ink">{line.name}</span>
                {line.optional && (
                  <span className="ml-2 text-xs text-ink-muted">
                    {line.selected ? t("optionalChosen") : t("optionalNotChosen")}
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums text-ink-soft">{money(offerLine(line).net)}</span>
            </li>
          ),
        )}
      </ul>
      <p className="text-right text-base font-semibold text-ink tabular-nums">{money(offer.total)}</p>
    </section>
  );
}
