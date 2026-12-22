"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useProfile, useSession } from "@/features/account/queries";
import { fieldErrors } from "@/features/invoices/schemas";
import { offerErrorCode } from "./errors";
import { offerEmailTemplate } from "./logic";
import { useSendOffer } from "./queries";
import { offerEmailSchema } from "./schemas";
import type { OfferRow } from "./types";

/**
 * "Send by e-mail" (like an invoice): the subject and the text from the
 * template, both can be changed; the PDF is attached and the link to the
 * client's page goes under the text on its own. A copy to the sender.
 */
export function SendOfferDialog({
  open,
  onOpenChange,
  offer,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offer: OfferRow;
  onSent: () => void;
}) {
  const t = useTranslations("offers.send");
  const tTemplate = useTranslations("offers.email");
  const tErrors = useTranslations("invoices.fieldErrors");
  const tFailure = useTranslations("offers.errors");
  const { user } = useSession();
  const profile = useProfile();
  const send = useSendOffer(offer.id);
  const company = offer.snapshot.supplier?.name ?? "";
  const sender = profile.display_name?.trim() || company;
  const [template] = useState(() =>
    offerEmailTemplate(offer, company, sender, (key, values) => tTemplate(key, values)),
  );
  const [to, setTo] = useState(offer.customer.email ?? "");
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [ccSelf, setCcSelf] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = { to: to.trim(), subject, body, ccSelf };
    const parsed = offerEmailSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await send.mutateAsync(input);
      onSent();
    } catch {
      // Shown in the dialog.
    }
  }

  const error = (key: string) => {
    const code = errors[key];
    if (!code) return undefined;
    return tErrors.has(code) ? tErrors(code) : tErrors("invalid");
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,560px)]"
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="offer-send-form">
        <FormField id="offer-send-to" label={t("to")} error={error("to")}>
          <Input
            id="offer-send-to"
            type="email"
            value={to}
            autoComplete="email"
            onChange={(event) => setTo(event.target.value)}
          />
        </FormField>
        <FormField id="offer-send-subject" label={t("subject")} error={error("subject")}>
          <Input
            id="offer-send-subject"
            value={subject}
            maxLength={200}
            onChange={(event) => setSubject(event.target.value)}
          />
        </FormField>
        <FormField id="offer-send-body" label={t("body")} error={error("body")}>
          <Textarea
            id="offer-send-body"
            value={body}
            rows={8}
            maxLength={5000}
            onChange={(event) => setBody(event.target.value)}
          />
        </FormField>
        <p className="text-xs text-ink-muted">{t("attachment")}</p>
        {user.email && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
            <Checkbox checked={ccSelf} onCheckedChange={(checked) => setCcSelf(checked === true)} />
            {t("ccSelf", { email: user.email })}
          </label>
        )}
        {send.isError && <FormAlert>{tFailure(offerErrorCode(send.error))}</FormAlert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={send.isPending} data-testid="offer-send-submit">
            {t("submit")}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
