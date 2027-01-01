"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  CheckIcon,
  KanbanSquareIcon,
  LoaderCircleIcon,
  MilestoneIcon,
  ReceiptTextIcon,
  TableIcon,
  UserPlusIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { CurrencyPicker } from "@/components/ui/currency-picker";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { canonicalResource } from "@/features/mcp/address";
import { AddressCopy, ConnectGuide } from "@/features/mcp/connect-steps";
import { INDUSTRY_KEYS, type IndustryKey } from "@/features/onboarding/industries";
import { track } from "@/lib/analytics/client";
import { APP_HOME_PATH, COMPANY_PATH } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { SPACE_LOCALES, type SpaceLocale } from "./create-space";
import { SPACE_INTRO_KEY } from "./space-intro";
import { useUserSettings } from "./queries";
import { createSpaceAction, loadSpaceEligibility, type SpaceEligibility } from "./space-actions";
import { COMPANY_NAME_MAX } from "./spaces";

type FormError = "required" | "readOnly" | "cap" | "plan" | "failed" | "invalid";

export function SpaceCreateDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("spaces.create");
  const tIndustry = useTranslations("onboarding.industry.industries");
  const settings = useUserSettings();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState<IndustryKey | "">("");
  const [currency, setCurrency] = useState(settings.currency);
  const [language, setLanguage] = useState<SpaceLocale>(
    (SPACE_LOCALES as readonly string[]).includes(settings.locale) ? (settings.locale as SpaceLocale) : "en",
  );
  const [eligibility, setEligibility] = useState<SpaceEligibility | null>(null);
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    loadSpaceEligibility()
      .then((result) => live && setEligibility(result))
      .catch(() => live && setEligibility({ ok: false }));
    return () => {
      live = false;
    };
  }, []);

  const blocked: FormError | null =
    eligibility && eligibility.ok && !eligibility.allowed ? eligibility.reason : null;
  const industries = useMemo(
    () => INDUSTRY_KEYS.map((key) => ({ value: key, label: tIndustry(`${key}.label`) })),
    [tIndustry],
  );
  const languages = useMemo(
    () => SPACE_LOCALES.map((code) => ({ value: code, label: t(`languages.${code}`) })),
    [t],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = name.trim().slice(0, COMPANY_NAME_MAX);
    if (!clean) {
      setError("required");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await createSpaceAction({
        name: clean,
        industry: industry || null,
        currency,
        locale: language,
      });
      if (!result.ok) {
        setError(
          result.error === "cap" || result.error === "readOnly" || result.error === "plan" || result.error === "invalid"
            ? result.error
            : "failed",
        );
        setPending(false);
        return;
      }
      try {
        window.sessionStorage.setItem(SPACE_INTRO_KEY, result.spaceId);
      } catch {
        // Private mode without storage: the company is there, only the introduction is skipped.
      }
      // The cookie names the new company already: a full load starts everything over in it.
      window.location.assign(APP_HOME_PATH);
    } catch {
      setError("failed");
      setPending(false);
    }
  }

  const shownError = error ?? blocked;
  const disabled = pending || Boolean(blocked) || eligibility === null;

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t("title")}
      closeLabel={t("close")}
    >
      <form onSubmit={submit} className="flex flex-col gap-5" data-testid="space-create-dialog">
        <p className="text-sm text-ink-soft">{t("text")}</p>
        <FormField id="space-create-name" label={t("name")} error={error === "required" ? t("required") : undefined}>
          <Input
            {...fieldA11y("space-create-name", error === "required" ? true : undefined)}
            value={name}
            maxLength={COMPANY_NAME_MAX}
            autoComplete="organization"
            placeholder={t("namePlaceholder")}
            autoFocus
            onChange={(event) => {
              setName(event.target.value);
              if (error === "required") setError(null);
            }}
          />
        </FormField>
        <FormField id="space-create-industry" label={t("industry")}>
          <Select
            value={industry || null}
            items={industries}
            onValueChange={(next) => setIndustry(typeof next === "string" ? (next as IndustryKey) : "")}
          >
            <SelectTrigger id="space-create-industry">
              <SelectValue placeholder={t("industryPlaceholder")} />
            </SelectTrigger>
            <SelectContent className="max-h-[min(var(--available-height),360px)]">
              {industries.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="space-create-currency" label={t("currency")}>
            <CurrencyPicker
              id="space-create-currency"
              value={currency}
              country={settings.country_code}
              onChange={setCurrency}
            />
          </FormField>
          <FormField id="space-create-language" label={t("language")}>
            <Select
              value={language}
              items={languages}
              onValueChange={(next) => {
                if (next === "cs" || next === "en") setLanguage(next);
              }}
            >
              <SelectTrigger id="space-create-language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {languages.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>
        <p className="text-xs text-ink-muted">{t("free")}</p>
        {shownError && shownError !== "required" && (
          <FormAlert>
            {shownError === "cap" && eligibility?.ok
              ? t("errors.cap", { cap: eligibility.cap })
              : t(`errors.${shownError}`)}
          </FormAlert>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={disabled} aria-busy={pending} data-testid="space-create-submit">
            {pending && <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />}
            {t("submit")}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

export function SpaceIntroDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useTranslations("spaces.intro");
  const [step, setStep] = useState<"ready" | "ai">("ready");
  const [serverUrl, setServerUrl] = useState("");
  useEffect(() => {
    setServerUrl(canonicalResource(window.location.origin));
  }, []);
  useEffect(() => {
    if (step === "ai") track("claude_connect_nudge", { where: "company", action: "shown" });
  }, [step]);

  const ready = [
    { key: "stages", icon: KanbanSquareIcon },
    { key: "tables", icon: TableIcon },
    { key: "numbers", icon: ReceiptTextIcon },
  ] as const;

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={step === "ready" ? t("title", { name }) : t("aiTitle")}
      closeLabel={t("close")}
    >
      {step === "ready" ? (
        <div className="flex flex-col gap-5" data-testid="space-intro">
          <p className="text-sm text-ink-soft">{t("text")}</p>
          <ul className="flex flex-col gap-3" data-stagger="">
            {ready.map(({ key, icon: Icon }) => (
              <li key={key} className="flex items-start gap-3">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-violet/15 text-violet">
                  <Icon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <CheckIcon aria-hidden className="size-3.5 text-green" />
                    {t(`ready.${key}.title`)}
                  </span>
                  <span className="text-xs text-ink-muted">{t(`ready.${key}.text`)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link
              href="/app/milniky"
              onClick={onClose}
              className={cn(buttonVariants({ variant: "outline" }), "justify-start")}
            >
              <MilestoneIcon aria-hidden />
              {t("milestone")}
            </Link>
            <Link
              href={COMPANY_PATH}
              onClick={onClose}
              className={cn(buttonVariants({ variant: "outline" }), "justify-start")}
            >
              <UserPlusIcon aria-hidden />
              {t("invite")}
            </Link>
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={() => setStep("ai")} data-testid="space-intro-next">
              {t("next")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5" data-testid="space-intro-ai">
          <p className="text-sm text-ink-soft">{t("aiText", { name })}</p>
          {serverUrl && (
            <>
              <AddressCopy serverUrl={serverUrl} />
              <ConnectGuide serverUrl={serverUrl} where="company" />
            </>
          )}
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                track("claude_connect_nudge", { where: "company", action: "later" });
                onClose();
              }}
            >
              {t("later")}
            </Button>
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
