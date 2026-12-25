import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { invoiceContext } from "@/features/invoices/server/context";
import { InvoiceError } from "@/features/invoices/errors";
import { offerErrorCode } from "@/features/offers/errors";
import {
  emptyGroup,
  emptyItem,
  itemFromPriceItem,
  offerDisplayStatus,
  offerEmailTemplate,
  offerNumberLabel,
  priceChanged,
  roundMoney,
  roundQuantity,
} from "@/features/offers/logic";
import { createOffer, fetchOffer, newOfferVersion, saveOfferDraft } from "@/features/offers/ops";
import { offerDraftSchema } from "@/features/offers/schemas";
import { createInvoiceFromOffer } from "@/features/offers/server/invoice";
import { sendOfferEmail } from "@/features/offers/server/send";
import { stateFromOffer, toDraft, defaultRate } from "@/features/offers/editor-state";
import { computeOfferTotals, offerLine } from "@/features/offers/totals";
import {
  OFFER_FILTERS,
  OFFER_LIMITS,
  OFFER_LIST_COLUMNS,
  offerPath,
  toOfferListRow,
  type OfferItem,
  type OfferLine,
  type OfferRow,
} from "@/features/offers/types";
import { invoicePath } from "@/features/invoices/types";
import { PRICE_ITEM_COLUMNS, type PriceItem } from "@/features/price-lists/types";
import { todayIsoDate } from "@/lib/format";
import { before as readBefore } from "../records";
import { defineTool, ToolError, type ToolContext } from "../types";
import { inserted, isoDate, mustFind, ops, quoted, READ_LIMIT, updated, uuid } from "./shared";

/**
 * Offers (36.4): built from the price lists, sent to the client, turned into
 * an invoice. Never any text from the model: the e-mail is the template,
 * the document is the company's own texts.
 */

const via = (ctx: ToolContext) => (ctx.via === "mcp" ? "mcp" : "grady");

const discountInput = z
  .object({
    percent: z.number().min(0).max(100).optional(),
    amount: z.number().min(0).max(OFFER_LIMITS.price).optional(),
  })
  .refine((value) => value.percent === undefined || value.amount === undefined, "percent or amount");

const itemInput = z.object({
  /** An item of a price list: copied with its price (unitPrice overrides it). */
  priceListItemId: uuid.optional(),
  name: z.string().trim().min(1).max(OFFER_LIMITS.itemName).optional(),
  description: z.string().trim().max(OFFER_LIMITS.description).nullable().optional(),
  quantity: z.number().min(0).max(OFFER_LIMITS.quantity).optional(),
  unit: z.string().trim().min(1).max(OFFER_LIMITS.unit).optional(),
  unitPrice: z.number().min(0).max(OFFER_LIMITS.price).optional(),
  vatRate: z.number().min(0).max(100).optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).max(OFFER_LIMITS.price).optional(),
  optional: z.boolean().optional(),
  /** The heading of the group the item belongs under ("Etapa 1"); a new heading starts where it changes. */
  group: z.string().trim().max(OFFER_LIMITS.itemName).optional(),
});
type ItemInput = z.infer<typeof itemInput>;

const customerInput = z.object({
  name: z.string().trim().max(200).optional(),
  email: z.email().max(254).optional(),
  companyRegNo: z.string().trim().max(20).optional(),
  vatNo: z.string().trim().max(20).optional(),
  street: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().length(2).optional(),
});

async function readOffer(ctx: ToolContext, id: string): Promise<OfferRow> {
  const offer = await fetchOffer(ops(ctx), id);
  if (!offer || offer.user_id !== ctx.workspaceId) throw new ToolError("notFound");
  return offer;
}

/** The price list items an input names, read through RLS (price_lists: view). */
async function priceItemsOf(ctx: ToolContext, items: readonly ItemInput[]): Promise<Map<string, PriceItem>> {
  const ids = [...new Set(items.flatMap((item) => (item.priceListItemId ? [item.priceListItemId] : [])))];
  if (!ids.length) return new Map();
  const { data, error } = await ctx.db
    .from("price_list_items")
    .select(PRICE_ITEM_COLUMNS)
    .eq("user_id", ctx.workspaceId)
    .in("id", ids);
  if (error) throw error;
  const found = new Map(data.map((item) => [item.id, item]));
  for (const id of ids) {
    if (!found.has(id)) throw new ToolError("notFound", `No price list item ${id} the user can see.`);
  }
  return found;
}

/** The lines of an input, with group headings where the group changes. */
function linesOf(
  items: readonly ItemInput[],
  priced: Map<string, PriceItem>,
  options: { vat: boolean; country: string | undefined; lastGroup?: string | null },
): OfferLine[] {
  const out: OfferLine[] = [];
  let group = options.lastGroup ?? null;
  for (const item of items) {
    if (item.group && item.group !== group) {
      out.push(emptyGroup(item.group));
      group = item.group;
    }
    const source = item.priceListItemId ? priced.get(item.priceListItemId) : undefined;
    const rate = defaultRate(options.vat, options.country);
    let line: OfferItem = source
      ? itemFromPriceItem(source, { vat: options.vat, defaultRate: rate, quantity: item.quantity ?? 1 })
      : { ...emptyItem(), vat_rate: rate };
    if (!source && !item.name) throw new ToolError("invalid", "An item without priceListItemId needs a name.");
    line = applyItem(line, item, options.vat);
    out.push(line);
  }
  return out;
}

function applyItem(line: OfferItem, item: Partial<ItemInput>, vat: boolean): OfferItem {
  const next: OfferItem = { ...line };
  if (item.name !== undefined) next.name = item.name;
  if (item.description !== undefined) next.description = item.description || null;
  if (item.quantity !== undefined) next.quantity = roundQuantity(item.quantity);
  if (item.unit !== undefined) next.unit = item.unit;
  if (item.unitPrice !== undefined) next.unit_price = roundMoney(item.unitPrice);
  if (item.vatRate !== undefined && vat) next.vat_rate = roundMoney(item.vatRate);
  if (item.discountPercent !== undefined) {
    next.discount = item.discountPercent > 0 ? { type: "percent", value: roundMoney(item.discountPercent) } : null;
  }
  if (item.discountAmount !== undefined) {
    next.discount = item.discountAmount > 0 ? { type: "amount", value: roundMoney(item.discountAmount) } : null;
  }
  if (item.optional !== undefined) {
    next.optional = item.optional;
    next.selected = false;
  }
  return next;
}

function discountOf(input: z.infer<typeof discountInput> | null | undefined) {
  if (!input) return null;
  if (input.percent !== undefined && input.percent > 0) return { type: "percent" as const, value: roundMoney(input.percent) };
  if (input.amount !== undefined && input.amount > 0) return { type: "amount" as const, value: roundMoney(input.amount) };
  return null;
}

/** An offer as the model reads it: what the document says, ids to change it by. */
function describeOffer(offer: OfferRow, today: string) {
  const totals = computeOfferTotals(
    offer.items,
    offer.vat_mode,
    offer.discount_kind,
    offer.discount_value,
  );
  return {
    offerId: offer.id,
    dealId: offer.deal_id,
    number: offer.number,
    version: offer.version,
    status: offerDisplayStatus(offer, today),
    title: offer.title,
    currency: offer.currency,
    language: offer.locale,
    client: offer.customer,
    validUntil: offer.valid_until,
    vat: offer.vat_mode === "vat",
    items: offer.items.map((line) =>
      line.kind === "group"
        ? { itemId: line.id, kind: "group", name: line.name }
        : {
            itemId: line.id,
            kind: "item",
            name: line.name,
            description: line.description,
            quantity: line.quantity,
            unit: line.unit,
            unitPrice: line.unit_price,
            vatRate: offer.vat_mode === "vat" ? line.vat_rate : null,
            discount: line.discount,
            optional: line.optional,
            chosenByClient: line.optional ? line.selected : null,
            fromPriceList: line.source !== null,
            priceChanged: priceChanged(line),
            total: offerLine(line).net,
          },
    ),
    discount: offer.discount_kind ? { type: offer.discount_kind, value: offer.discount_value } : null,
    totals: {
      items: totals.itemsTotal,
      discount: totals.discount,
      withoutVat: totals.subtotal,
      vat: totals.vatTotal,
      total: totals.total,
    },
    sentAt: offer.sent_at,
    viewedAt: offer.viewed_at,
    decidedAt: offer.decided_at,
    clientName: offer.decision_name,
    clientMessage: offer.decision_message,
  };
}

const DRAFT_FIELDS = [
  "title",
  "contact_id",
  "customer",
  "items",
  "currency",
  "locale",
  "discount_kind",
  "discount_value",
  "valid_until",
];

export const offerTools = [
  defineTool({
    name: "list_offers",
    section: "pipeline",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "List the company's price offers, newest activity first: number, version, status (draft, sent, viewed, accepted, declined, expired, superseded), client, deal, total. Filter by status or by a deal. 25 at a time; use offset for more.",
    input: z.object({
      status: z.enum(OFFER_FILTERS).optional(),
      dealId: uuid.optional(),
      offset: z.number().int().min(0).max(5000).optional(),
    }),
    describe: (_input, t) => t("list_offers"),
    async execute(ctx, input) {
      const today = todayIsoDate(ctx.settings);
      let query = ctx.db
        .from("offers")
        .select(`${OFFER_LIST_COLUMNS}, deal:deals!offers_deal_fkey(title)`)
        .eq("user_id", ctx.workspaceId);
      if (input.dealId) query = query.eq("deal_id", input.dealId);
      const status = input.status ?? "all";
      if (status === "expired") {
        query = query.in("status", ["sent", "viewed"]).is("superseded_by", null).lt("valid_until", today);
      } else if (status !== "all") {
        query = query.eq("status", status);
      }
      const offset = input.offset ?? 0;
      const { data, error } = await query
        .order("updated_at", { ascending: false })
        .range(offset, offset + READ_LIMIT - 1);
      if (error) throw error;
      return {
        output: {
          offers: data.map((row) => {
            const offer = toOfferListRow(row);
            return {
              offerId: offer.id,
              dealId: offer.deal_id,
              deal: (row as { deal?: { title?: string } | null }).deal?.title ?? null,
              number: offer.number,
              version: offer.version,
              status: offerDisplayStatus(offer, today),
              client: offer.customer.name ?? null,
              currency: offer.currency,
              withoutVat: offer.subtotal,
              total: offer.total,
              validUntil: offer.valid_until,
            };
          }),
          offset,
        },
        href: "/app/finance?tab=offers",
      };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "get_offer",
    section: "pipeline",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "Read one price offer with its items (itemId, name, quantity, unit, unit price WITHOUT VAT, VAT rate, discount, optional and whether the client chose it, from a price list, changed price), totals, validity and the client's answer.",
    input: z.object({ offerId: uuid }),
    describe: (_input, t) => t("get_offer"),
    async execute(ctx, input) {
      const offer = await readOffer(ctx, input.offerId);
      return { output: describeOffer(offer, todayIsoDate(ctx.settings)), href: offerPath(offer.id) };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "create_offer",
    section: "pipeline",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Create a price offer (a draft) for a deal: the client comes from the deal's contact. Items from a price list by priceListItemId (its price is copied; unitPrice overrides it) or custom ones with a name and unitPrice, each with quantity, discountPercent or discountAmount, optional (the client ticks it) and group (a heading such as 'Etapa 1'). Prices WITHOUT VAT. discount = for the whole offer. Never sends it: send_offer does, after the user's word.",
    input: z.object({
      dealId: uuid,
      title: z.string().trim().max(OFFER_LIMITS.title).optional(),
      items: z.array(itemInput).max(OFFER_LIMITS.lines).optional(),
      discount: discountInput.optional(),
      validUntil: isoDate.optional(),
      language: z.enum(["cs", "en"]).optional(),
    }),
    describe: (input, t) => t("create_offer", { count: input.items?.length ?? 0 }),
    async execute(ctx, input) {
      const deal = await mustFind(
        ctx.db
          .from("deals")
          .select("id, title")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.dealId)
          .is("deleted_at", null)
          .maybeSingle(),
      );
      const priced = await priceItemsOf(ctx, input.items ?? []);
      // The draft first: its snapshot says whether the company is a VAT payer.
      let offer = await createOffer(ops(ctx), {
        workspaceId: ctx.workspaceId,
        dealId: deal.id,
        locale: input.language ?? (ctx.locale === "en" ? "en" : "cs"),
        from: via(ctx),
        draft: { title: input.title, validUntil: input.validUntil ?? null },
      });
      if (input.items?.length || input.discount) {
        const lines = linesOf(input.items ?? [], priced, {
          vat: offer.vat_mode === "vat",
          country: offer.snapshot.supplier?.country,
        });
        const firstList = [...priced.values()][0];
        const state = stateFromOffer(offer);
        const parsed = offerDraftSchema.safeParse(
          toDraft({
            ...state,
            items: lines.slice(0, OFFER_LIMITS.lines),
            currency: firstList ? await listCurrency(ctx, firstList.price_list_id, state.currency) : state.currency,
            discount: discountOf(input.discount),
          }),
        );
        if (!parsed.success) throw new ToolError("invalid");
        offer = await saveOfferDraft(ops(ctx), offer.id, parsed.data, via(ctx));
      }
      return {
        output: describeOffer(offer, todayIsoDate(ctx.settings)),
        records: [inserted("offers", offer.id)],
        summary: ctx.t("created_offer", { title: quoted(deal.title) }),
        href: offerPath(offer.id),
      };
    },
    undoable: true,
    invalidates: ["pipeline"],
  }),

  defineTool({
    name: "update_offer",
    section: "pipeline",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Change a price offer: title, validUntil, discount (null removes it), client details, add items (same shape as create_offer), change items by itemId (quantity, unitPrice, discountPercent, discountAmount, optional, name, description), remove items by itemId. A draft changes in place; an offer already sent gets a new version (version 2 as a draft, the sent one stays in the history) and the change goes there.",
    input: z.object({
      offerId: uuid,
      title: z.string().trim().max(OFFER_LIMITS.title).optional(),
      validUntil: isoDate.optional(),
      discount: discountInput.nullable().optional(),
      client: customerInput.optional(),
      addItems: z.array(itemInput).max(OFFER_LIMITS.lines).optional(),
      changeItems: z
        .array(itemInput.omit({ priceListItemId: true, group: true }).extend({ itemId: z.string().min(1).max(64) }))
        .max(OFFER_LIMITS.lines)
        .optional(),
      removeItemIds: z.array(z.string().min(1).max(64)).max(OFFER_LIMITS.lines).optional(),
    }),
    describe: (_input, t) => t("update_offer", { title: "" }),
    async execute(ctx, input) {
      let offer = await readOffer(ctx, input.offerId);
      let records;
      if (offer.status !== "draft") {
        const before = await fetchDraftOf(ctx, offer);
        offer = await newOfferVersion(ops(ctx), offer.id);
        records = before ? null : [inserted("offers", offer.id)];
      }
      const previous = await readBefore(ctx.db, "offers", { id: offer.id }, DRAFT_FIELDS);
      const priced = await priceItemsOf(ctx, input.addItems ?? []);
      const state = stateFromOffer(offer);
      const vat = offer.vat_mode === "vat";
      let items = state.items;
      if (input.removeItemIds?.length) {
        const gone = new Set(input.removeItemIds);
        items = items.filter((line) => !gone.has(line.id));
      }
      for (const change of input.changeItems ?? []) {
        const index = items.findIndex((line) => line.id === change.itemId && line.kind === "item");
        if (index < 0) throw new ToolError("notFound", `No item ${change.itemId} in the offer.`);
        items = items.map((line, at) => (at === index && line.kind === "item" ? applyItem(line, change, vat) : line));
      }
      if (input.addItems?.length) {
        const lastGroup = [...items].reverse().find((line) => line.kind === "group")?.name ?? null;
        items = [
          ...items,
          ...linesOf(input.addItems, priced, { vat, country: offer.snapshot.supplier?.country, lastGroup }),
        ];
      }
      if (items.length > OFFER_LIMITS.lines) throw new ToolError("invalid", `At most ${OFFER_LIMITS.lines} rows.`);
      const customer = { ...state.customer };
      if (input.client) {
        const map = {
          name: input.client.name,
          email: input.client.email,
          company_reg_no: input.client.companyRegNo,
          vat_no: input.client.vatNo,
          street: input.client.street,
          city: input.client.city,
          postal_code: input.client.postalCode,
          country: input.client.country,
        };
        for (const [key, value] of Object.entries(map)) {
          if (value !== undefined) customer[key as keyof typeof customer] = value;
        }
      }
      const parsed = offerDraftSchema.safeParse(
        toDraft({
          ...state,
          title: input.title ?? state.title,
          validUntil: input.validUntil ?? state.validUntil,
          discount: input.discount === undefined ? state.discount : discountOf(input.discount),
          customer,
          items,
        }),
      );
      if (!parsed.success) throw new ToolError("invalid");
      const saved = await saveOfferDraft(ops(ctx), offer.id, parsed.data, via(ctx));
      return {
        output: describeOffer(saved, todayIsoDate(ctx.settings)),
        records: records ?? [updated("offers", saved.id, previous)],
        summary: ctx.t("updated_offer", { title: quoted(offerNumberLabel(saved, saved.title)) }),
        href: offerPath(saved.id),
      };
    },
    undoable: true,
    invalidates: ["pipeline"],
  }),

  defineTool({
    name: "send_offer",
    level: "delete",
    section: "invoices",
    action: "issue",
    kind: "write",
    risk: "confirm",
    description:
      "E-mail a price offer to the client: the PDF attached and a link to its page where the client accepts or declines it. The text is the app's template (never written by you); to: default the client's e-mail. The same right as sending an invoice. The user confirms it first.",
    input: z.object({
      offerId: uuid,
      to: z.email().max(254).optional(),
      ccSelf: z.boolean().optional(),
    }),
    describe: (input, t) => t("send_offer", { number: "", to: input.to ?? "" }),
    async prepare(ctx, input) {
      const offer = await readOffer(ctx, input.offerId);
      const to = input.to ?? offer.customer.email;
      if (!to) throw new ToolError("noRecipient", "The client has no e-mail; ask the user for it.");
      const template = await emailOf(offer);
      return {
        summary: ctx.t("send_offer", { number: offerNumberLabel(offer, offer.title), to }),
        preview: `${template.subject}\n\n${template.body}`,
        href: offerPath(offer.id),
      };
    },
    async execute(ctx, input) {
      const offer = await readOffer(ctx, input.offerId);
      const to = input.to ?? offer.customer.email;
      if (!to) throw new ToolError("noRecipient");
      const context = await invoiceContext();
      if (!context) throw new ToolError("forbidden");
      const template = await emailOf(offer);
      try {
        const sent = await sendOfferEmail(context, {
          offerId: offer.id,
          to,
          subject: template.subject,
          body: template.body,
          ccSelf: input.ccSelf ?? false,
          via: via(ctx),
        });
        return {
          output: { sent: true, number: sent.number, status: sent.status },
          summary: ctx.t("sent_offer", { number: offerNumberLabel(sent, sent.title), to }),
          href: offerPath(offer.id),
        };
      } catch (error) {
        throw new ToolError(offerErrorCode(error));
      }
    },
    undoable: false,
    invalidates: ["pipeline"],
  }),

  defineTool({
    name: "offer_to_invoice",
    section: "invoices",
    action: "issue",
    kind: "write",
    risk: "instant",
    description:
      "Make an invoice draft from a sent or accepted price offer: its client and its items (with the client's chosen optional items, discounts as their own lines). Never issues the invoice.",
    input: z.object({ offerId: uuid }),
    describe: (_input, t) => t("offer_to_invoice", { number: "" }),
    async execute(ctx, input) {
      const offer = await readOffer(ctx, input.offerId);
      const context = await invoiceContext();
      if (!context) throw new ToolError("forbidden");
      let invoiceId: string;
      try {
        invoiceId = await createInvoiceFromOffer(context, offer.id, via(ctx));
      } catch (error) {
        if (error instanceof InvoiceError) throw new ToolError(error.code);
        throw new ToolError(offerErrorCode(error));
      }
      return {
        output: { invoiceId },
        records: [inserted("invoices", invoiceId)],
        summary: ctx.t("offer_invoiced", { number: offerNumberLabel(offer, offer.title) }),
        href: invoicePath(invoiceId),
      };
    },
    undoable: true,
    invalidates: ["finance", "pipeline"],
  }),
];

/** A draft the offer already has (a new version returns it instead of a second one). */
async function fetchDraftOf(ctx: ToolContext, offer: OfferRow): Promise<string | null> {
  const { data, error } = await ctx.db
    .from("offers")
    .select("id")
    .eq("root_id", offer.root_id)
    .eq("status", "draft")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

async function listCurrency(ctx: ToolContext, listId: string, fallback: string): Promise<string> {
  const { data } = await ctx.db.from("price_lists").select("currency").eq("id", listId).maybeSingle();
  return data?.currency ?? fallback;
}

/** The e-mail's template in the offer's language: the same text the screen prefills. */
async function emailOf(offer: OfferRow) {
  const company = offer.snapshot.supplier?.name ?? "";
  const t = await getTranslations({ locale: offer.locale, namespace: "offers.email" });
  return offerEmailTemplate(offer, company, company, (key, values) => t(key, values));
}
