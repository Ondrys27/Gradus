"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, CopyIcon, DownloadIcon, QrCodeIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { qrPath } from "@/features/invoices/document/qr";
import {
  LINK_TARGETS,
  linkSlug,
  targetPath,
  TRACKED_CHANNEL_KEYS,
  type TrackedChannel,
} from "@/features/marketing/attribution/links";
import { downloadBlob } from "@/lib/download";
import {
  createTrackedLink,
  sendWaitlistInvites,
  type CreateLinkResult,
  type InviteResult,
} from "../server/marketing-actions";

/**
 * The controls of Administration → Marketing (34.3): copying a link, its QR
 * code, the generator of tracked links and the invitation of the waitlist.
 */

/** Copies a text; the text itself stays selectable next to it. */
export function CopyText({ value, label, testId }: { value: string; label: string; testId?: string }) {
  const t = useTranslations("admin.marketing.links");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      title={value}
      data-testid={testId}
      onClick={() => {
        navigator.clipboard.writeText(value).then(
          () => setCopied(true),
          () => undefined,
        );
      }}
    >
      {copied ? <CheckIcon aria-hidden className="text-teal" /> : <CopyIcon aria-hidden />}
      {copied ? t("copied") : label}
      <span aria-live="polite" className="sr-only">
        {copied ? t("copied") : ""}
      </span>
    </Button>
  );
}

/** The QR code of a link as SVG, printable black on white whatever the theme. */
function QrImage({ value, label, className }: { value: string; label: string; className?: string }) {
  const qr = useMemo(() => qrPath(value), [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
      className={className ?? "size-40 shrink-0 rounded-lg bg-white p-1 text-black"}
    >
      <path d={qr.d} fill="currentColor" />
    </svg>
  );
}

function downloadQr(value: string, code: string) {
  const qr = qrPath(value);
  const size = qr.size + 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${size} ${size}" width="${size * 12}" height="${size * 12}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${size}" height="${size}" fill="white"/><path d="${qr.d}" fill="black"/></svg>`;
  downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `link-${code}-qr.svg`);
}

/** The QR code of a short link with a download, in a dialog. */
export function LinkQrButton({ link, code }: { link: string; code: string }) {
  const t = useTranslations("admin.marketing.links");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t("qrFor", { code })}
        title={t("qrFor", { code })}
        onClick={() => setOpen(true)}
      >
        <QrCodeIcon aria-hidden />
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title={t("qrTitle")} closeLabel={t("close")}>
        <div className="flex flex-col items-center gap-4">
          <QrImage value={link} label={t("qrFor", { code })} className="size-56 rounded-xl bg-white p-2 text-black" />
          <p className="font-mono text-sm break-all text-ink-soft">{link}</p>
          <Button type="button" variant="secondary" onClick={() => downloadQr(link, code)}>
            <DownloadIcon aria-hidden />
            {t("downloadQr")}
          </Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}

type Created = Extract<CreateLinkResult, { ok: true }>;

/**
 * The generator: a channel, a campaign and a content (written any way, kept
 * as keys: "Video Boss → Employee" = video-boss-employee) and the page →
 * the link with UTM to copy, the short link that counts clicks, its QR code.
 */
export function TrackedLinkForm() {
  const t = useTranslations("admin.marketing.links");
  const router = useRouter();
  const id = useId();
  const [channel, setChannel] = useState<TrackedChannel>("instagram");
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [target, setTarget] = useState(targetPath("home", "cs"));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const channels = TRACKED_CHANNEL_KEYS.map((key) => ({ value: key, label: t(`channels.${key}`) }));
  const targets = LINK_TARGETS.flatMap((page) =>
    (["cs", "en"] as const).map((locale) => ({
      value: targetPath(page, locale),
      label: t("target", { page: t(`targets.${page}`), locale: locale.toUpperCase() }),
    })),
  );
  const campaignKey = linkSlug(campaign);
  const contentKey = linkSlug(content);

  const submit = () => {
    setError(null);
    if (!campaignKey) {
      setError(t("errors.campaign"));
      return;
    }
    startTransition(async () => {
      const result = await createTrackedLink({ channel, campaign, content, target });
      if (!result.ok) {
        setError(t(`errors.${result.error}`));
        return;
      }
      setCreated(result);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <form
        className="grid gap-4 md:grid-cols-2"
        data-testid="marketing-link-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <FormField id={`${id}-channel`} label={t("channel")}>
          <Select
            value={channel}
            items={channels}
            onValueChange={(next) => {
              if (typeof next === "string") setChannel(next as TrackedChannel);
            }}
          >
            <SelectTrigger id={`${id}-channel`} className="h-11 text-sm mouse:h-9" data-testid="marketing-link-channel">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[min(var(--available-height),320px)]">
              {channels.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField id={`${id}-target`} label={t("page")}>
          <Select
            value={target}
            items={targets}
            onValueChange={(next) => {
              if (typeof next === "string") setTarget(next);
            }}
          >
            <SelectTrigger id={`${id}-target`} className="h-11 text-sm mouse:h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[min(var(--available-height),320px)]">
              {targets.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id={`${id}-campaign`}
          label={t("campaign")}
          hint={campaignKey && campaignKey !== campaign ? t("savedAs", { key: campaignKey }) : t("campaignHint")}
        >
          <Input
            id={`${id}-campaign`}
            name="campaign"
            value={campaign}
            maxLength={80}
            autoComplete="off"
            placeholder={t("campaignPlaceholder")}
            onChange={(event) => setCampaign(event.target.value)}
          />
        </FormField>
        <FormField
          id={`${id}-content`}
          label={t("content")}
          hint={contentKey && contentKey !== content ? t("savedAs", { key: contentKey }) : t("contentHint")}
        >
          <Input
            id={`${id}-content`}
            name="content"
            value={content}
            maxLength={80}
            autoComplete="off"
            placeholder={t("contentPlaceholder")}
            onChange={(event) => setContent(event.target.value)}
          />
        </FormField>
        <div className="flex flex-col gap-2 md:col-span-2 md:flex-row md:items-center md:justify-end">
          {error && <FormAlert>{error}</FormAlert>}
          <Button type="submit" disabled={pending} data-testid="marketing-link-create">
            {t("create")}
          </Button>
        </div>
      </form>

      {created && (
        <div
          className="flex flex-col gap-4 rounded-xl border border-teal/30 bg-teal/5 p-4 sm:flex-row sm:items-start"
          data-testid="marketing-link-result"
        >
          <QrImage value={created.short} label={t("qrFor", { code: created.code })} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p className="text-sm font-medium text-ink">{created.created ? t("createdNew") : t("createdExisting")}</p>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-ink-muted">{t("short")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <code className="font-mono text-sm break-all text-ink" data-testid="marketing-link-short">
                  {created.short}
                </code>
                <CopyText value={created.short} label={t("copy")} />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-ink-muted">{t("full")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 font-mono text-xs break-all text-ink-soft" data-testid="marketing-link-full">
                  {created.full}
                </code>
                <CopyText value={created.full} label={t("copy")} />
              </div>
            </div>
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={() => downloadQr(created.short, created.code)}>
                <DownloadIcon aria-hidden />
                {t("downloadQr")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The invitation of the waitlist after launch: one click sends one batch to
 * confirmed people without an account (as many as Resend still allows),
 * with a promo code when one is chosen. Only once public sign-up is open.
 */
export function WaitlistInviteCard({
  invitable,
  signupOpen,
  codes,
}: {
  invitable: number;
  signupOpen: boolean;
  codes: { code: string; label: string }[];
}) {
  const t = useTranslations("admin.marketing.invite");
  const router = useRouter();
  const id = useId();
  const NONE = "none";
  const [promo, setPromo] = useState<string>(codes[0]?.code ?? NONE);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<InviteResult | null>(null);
  const items = [{ value: NONE, label: t("noCode") }, ...codes.map((code) => ({ value: code.code, label: code.label }))];

  const send = () =>
    startTransition(async () => {
      const answer = await sendWaitlistInvites(promo === NONE ? null : promo);
      setResult(answer);
      setConfirming(false);
      router.refresh();
    });

  if (!signupOpen) {
    return <p className="text-sm text-ink-muted" data-testid="waitlist-invite-closed">{t("closed")}</p>;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="waitlist-invite">
      <FormField id={`${id}-promo`} label={t("code")} hint={t("codeHint")} className="max-w-sm">
        <Select
          value={promo}
          items={items}
          onValueChange={(next) => {
            if (typeof next === "string") setPromo(next);
          }}
        >
          <SelectTrigger id={`${id}-promo`} className="h-11 text-sm mouse:h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-[min(var(--available-height),320px)]">
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <div>
        <Button type="button" disabled={invitable === 0 || pending} onClick={() => setConfirming(true)}>
          <SendIcon aria-hidden />
          {t("send", { count: invitable })}
        </Button>
      </div>
      {result &&
        (result.ok ? (
          <p className="text-sm text-ink" role="status">
            {t("sent", { sent: result.sent, failed: result.failed, remaining: result.remaining })}
          </p>
        ) : (
          <FormAlert>{t(`errors.${result.error}`)}</FormAlert>
        ))}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("confirmTitle")}
        description={t("confirmText", {
          count: invitable,
          code: promo === NONE ? t("noCode") : promo,
        })}
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        closeLabel={t("cancel")}
        pending={pending}
        onConfirm={send}
      />
    </div>
  );
}
