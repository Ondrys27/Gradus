"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useProfile, useUserSettings } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { useInvoiceProfile } from "@/features/invoices/queries";
import { ACCENT_PRESETS } from "@/features/invoices/types";
import { settingsHref } from "@/features/settings/groups";
import { todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { OfferPaper } from "./document/html";
import { useOfferDocument } from "./document/use-document";
import { emptyGroup, itemFromPriceItem } from "./logic";
import { useOfferProfile, useSaveOfferProfile } from "./queries";
import { offerProfileSchema } from "./schemas";
import { DEFAULT_OFFER_PROFILE, OFFER_LIMITS, type OfferLine, type OfferProfile, type OfferSnapshot } from "./types";

type Form = Omit<OfferProfile, "user_id">;

/**
 * Settings → Work → Offers (36.4): the one look of the offers, with the
 * offer itself next to the form changing as one types. The company's details
 * come from the invoice details, the logo from the company logo (Settings →
 * Account). Owner only.
 */
export function OfferSettingsPage() {
  const t = useTranslations("offers.settings");
  const workspace = useWorkspace();
  const profile = useOfferProfile();
  if (workspace.role !== "owner") return <p className="text-sm text-ink-muted">{t("ownerOnly")}</p>;
  if (profile.isPending) return <Skeleton className="h-[70dvh] w-full" />;
  if (profile.isError) return <FormAlert>{t("loadFailed")}</FormAlert>;
  return <SettingsForm key={profile.data ? "saved" : "new"} saved={profile.data} />;
}

function SettingsForm({ saved }: { saved: OfferProfile | null }) {
  const t = useTranslations("offers.settings");
  const tSample = useTranslations("offers.sample");
  const settings = useFormatSettings();
  const userSettings = useUserSettings();
  const account = useProfile();
  const invoiceProfile = useInvoiceProfile();
  const save = useSaveOfferProfile();
  const [form, setForm] = useState<Form>(() => {
    if (!saved) return { ...DEFAULT_OFFER_PROFILE };
    const { user_id: _owner, ...rest } = saved;
    void _owner;
    return rest;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const change = (patch: Partial<Form>) => {
    setDone(false);
    setForm((current) => ({ ...current, ...patch }));
  };

  const supplier = invoiceProfile.data;
  const snapshot = useMemo<OfferSnapshot>(
    () => ({
      supplier: supplier
        ? {
            name: supplier.name,
            company_reg_no: supplier.company_reg_no ?? undefined,
            vat_no: supplier.vat_no ?? undefined,
            vat_payer: supplier.vat_payer,
            street: supplier.street ?? undefined,
            city: supplier.city ?? undefined,
            postal_code: supplier.postal_code ?? undefined,
            country: supplier.country,
            email: supplier.email ?? undefined,
            phone: supplier.phone ?? undefined,
          }
        : { name: account.company_name ?? account.display_name ?? "" },
      intro: form.intro_text ?? undefined,
      closing: form.closing_text ?? undefined,
      footer: form.footer_text ?? undefined,
      accent: form.accent_color,
      valid_days: form.valid_days,
      signature: {
        name: form.signature_name ?? undefined,
        title: form.signature_title ?? undefined,
        phone: form.signature_phone ?? undefined,
      },
      logo_url: form.show_logo ? (account.company_logo_url ?? undefined) : undefined,
    }),
    [supplier, account, form],
  );

  const vat = Boolean(supplier?.vat_payer);
  const today = todayIsoDate(settings);
  const year = today.slice(0, 4);
  const sampleItems = useMemo<OfferLine[]>(() => {
    const rate = vat ? (supplier?.country === "CZ" ? 21 : 20) : 0;
    const item = (id: string, name: string, unit: string, price: number, quantity: number) =>
      itemFromPriceItem(
        { id, price_list_id: "sample", name, description: null, unit, unit_price: price, vat_rate: rate, code: null },
        { vat, defaultRate: rate, quantity },
      );
    const optional = { ...item("c", tSample("support"), tSample("month"), 1500, 3), optional: true };
    return [
      emptyGroup(tSample("stage")),
      item("a", tSample("design"), tSample("hour"), 1200, 12),
      item("b", tSample("build"), tSample("piece"), 18000, 1),
      optional,
    ];
  }, [tSample, vat, supplier?.country]);

  const validUntil = useMemo(() => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + form.valid_days);
    return date.toISOString().slice(0, 10);
  }, [today, form.valid_days]);

  const doc = useOfferDocument({
    number: `${form.number_prefix}${year}-0001`,
    version: 1,
    title: tSample("title"),
    createdOn: today,
    validUntil,
    currency: settings.currency,
    locale: userSettings.locale === "en" ? "en" : "cs",
    customer: { name: tSample("customer"), city: tSample("city") },
    items: sampleItems,
    vatMode: vat ? "vat" : "none",
    discount: null,
    snapshot,
    logo: snapshot.logo_url ?? null,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = offerProfileSchema.safeParse(form);
    if (!parsed.success) {
      const out: Record<string, string> = {};
      for (const issue of parsed.error.issues) out[String(issue.path[0])] ??= issue.message;
      setErrors(out);
      return;
    }
    setErrors({});
    save.mutate({ input: form, created: !saved }, { onSuccess: () => setDone(true) });
  }

  const error = (key: string) => (errors[key] ? t(`errors.${errors[key] in ERROR_KEYS ? errors[key] : "invalid"}`) : undefined);

  return (
    <div className="flex w-full flex-col gap-6" data-testid="offer-settings">
      <div className="flex flex-col gap-1.5">
        <Link href={settingsHref("offers")} className="inline-flex items-center gap-1 text-sm text-violet hover:underline">
          <ArrowLeftIcon aria-hidden className="size-3.5" />
          {t("back")}
        </Link>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-ink">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-ink-soft">{t("description")}</p>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-5">
          <div className="rounded-2xl border border-line p-4 text-sm text-ink-soft">
            {supplier ? t("headerFromInvoices", { name: supplier.name }) : t("headerMissing")}{" "}
            <Link href={settingsHref("invoices")} className="text-violet hover:underline">
              {t("editHeader")}
            </Link>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-line p-4">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-ink">{t("logo")}</span>
              <span className="text-xs text-ink-muted">
                {account.company_logo_url ? t("logoHint") : t("logoMissing")}{" "}
                <Link href={settingsHref("companyLogo")} className="text-violet hover:underline">
                  {t("editLogo")}
                </Link>
              </span>
            </span>
            <Switch
              checked={form.show_logo}
              onCheckedChange={(checked) => change({ show_logo: checked })}
              aria-label={t("logo")}
            />
          </div>
          <FormField id="offer-intro" label={t("intro")} hint={t("introHint")} error={error("intro_text")}>
            <Textarea
              id="offer-intro"
              rows={4}
              maxLength={OFFER_LIMITS.text}
              value={form.intro_text ?? ""}
              onChange={(event) => change({ intro_text: event.target.value })}
            />
          </FormField>
          <FormField id="offer-closing" label={t("closing")} hint={t("closingHint")} error={error("closing_text")}>
            <Textarea
              id="offer-closing"
              rows={3}
              maxLength={OFFER_LIMITS.text}
              value={form.closing_text ?? ""}
              onChange={(event) => change({ closing_text: event.target.value })}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="offer-valid-days" label={t("validDays")} error={error("valid_days")}>
              <Input
                id="offer-valid-days"
                inputMode="numeric"
                value={String(form.valid_days)}
                onChange={(event) => {
                  const days = Number(event.target.value.replace(/\D/g, "") || 0);
                  change({ valid_days: Math.min(OFFER_LIMITS.validDays, days) });
                }}
              />
            </FormField>
            <FormField
              id="offer-prefix"
              label={t("prefix")}
              hint={t("prefixHint", { example: `${form.number_prefix}${year}-0001` })}
              error={error("number_prefix")}
            >
              <Input
                id="offer-prefix"
                maxLength={10}
                value={form.number_prefix}
                onChange={(event) => change({ number_prefix: event.target.value })}
              />
            </FormField>
          </div>
          <FormField id="offer-accent" label={t("color")} error={error("accent_color")}>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-label={t("colorPreset", { color: preset })}
                  title={preset}
                  aria-pressed={form.accent_color.toUpperCase() === preset}
                  onClick={() => change({ accent_color: preset })}
                  // A printed colour of the document, not a colour of the app.
                  style={{ backgroundColor: preset }}
                  className={cn(
                    "grid size-11 cursor-pointer place-items-center rounded-full border-2 border-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50 mouse:size-8",
                    form.accent_color.toUpperCase() === preset && "border-ink",
                  )}
                >
                  {form.accent_color.toUpperCase() === preset && <CheckIcon aria-hidden className="size-4 text-white" />}
                </button>
              ))}
              <Input
                id="offer-accent"
                value={form.accent_color}
                maxLength={7}
                className="w-28"
                aria-label={t("colorHex")}
                onChange={(event) => change({ accent_color: event.target.value.trim() })}
              />
            </div>
          </FormField>
          <FormField id="offer-footer" label={t("footer")} error={error("footer_text")}>
            <Textarea
              id="offer-footer"
              rows={2}
              maxLength={OFFER_LIMITS.footer}
              value={form.footer_text ?? ""}
              onChange={(event) => change({ footer_text: event.target.value })}
            />
          </FormField>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-sm font-semibold text-ink">{t("signature")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="offer-sign-name" label={t("signatureName")}>
                <Input
                  id="offer-sign-name"
                  maxLength={OFFER_LIMITS.signature}
                  value={form.signature_name ?? ""}
                  onChange={(event) => change({ signature_name: event.target.value })}
                />
              </FormField>
              <FormField id="offer-sign-title" label={t("signatureTitle")}>
                <Input
                  id="offer-sign-title"
                  maxLength={OFFER_LIMITS.signature}
                  value={form.signature_title ?? ""}
                  onChange={(event) => change({ signature_title: event.target.value })}
                />
              </FormField>
              <FormField id="offer-sign-phone" label={t("signaturePhone")} error={error("signature_phone")}>
                <PhoneInput
                  id="offer-sign-phone"
                  value={form.signature_phone ?? ""}
                  country={userSettings.country_code}
                  onChange={(value) => change({ signature_phone: value || null })}
                />
              </FormField>
            </div>
          </fieldset>
          {save.isError && <FormAlert>{t("saveFailed")}</FormAlert>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending} data-testid="offer-settings-save">
              {t("save")}
            </Button>
            {done && (
              <span role="status" className="text-sm text-green">
                {t("saved")}
              </span>
            )}
          </div>
        </form>
        <div className="min-w-0">
          <div className="lg:sticky lg:top-4">
            {doc && <OfferPaper doc={doc} label={t("previewLabel")} />}
          </div>
        </div>
      </div>
    </div>
  );
}

const ERROR_KEYS: Record<string, true> = {
  prefixInvalid: true,
  colorInvalid: true,
  phoneInvalid: true,
  tooLong: true,
  invalid: true,
};
