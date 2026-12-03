import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AtSignIcon, CheckIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useProfile, useSession, useUpdateProfile } from "@/features/account/queries";
import { normalizeUsernameInput, USERNAME_MAX, usernameProblem } from "@/features/profile/username";
import {
  usernameMetaKey,
  usernameSaveProblem,
  useUsernameAvailability,
  useUsernameMeta,
} from "@/features/profile/username-queries";
import { UsernameSuggestions } from "@/features/profile/username-suggestions";
import { APP_NAME } from "@/lib/constants";
import { track } from "@/lib/analytics/client";
import { StepShell } from "../step-shell";

/**
 * „Tvoje jméno v Gradusu" (34.4): the @username the database picked when the
 * account was made, prefilled and free to change. Availability is checked
 * while typing; a taken name gets three free ones to pick. Skipping keeps the
 * name the account already has.
 */
export function UsernameStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const t = useTranslations("onboarding.username");
  const tField = useTranslations("profile.details.username");
  const tActions = useTranslations("onboarding.actions");
  const { user } = useSession();
  const profile = useProfile();
  const meta = useUsernameMeta(user.id);
  const queryClient = useQueryClient();
  const updateProfile = useUpdateProfile();
  const [value, setValue] = useState(profile.username ?? "");
  const [saveError, setSaveError] = useState<"taken" | "cooldown" | "notAllowed" | "failed" | null>(null);
  const [picked, setPicked] = useState(false);
  const availability = useUsernameAvailability(value, profile.username);
  const problem = usernameProblem(value);
  const blocked = problem !== null || availability === "taken" || availability === "checking";

  async function next() {
    if (availability === "unchanged") {
      onNext();
      return;
    }
    if (blocked) return;
    setSaveError(null);
    try {
      await updateProfile.mutateAsync({ username: value });
    } catch (error) {
      setSaveError(usernameSaveProblem(error as { code?: string; message?: string }) ?? "failed");
      return;
    }
    track("username_changed", {
      from: "onboarding",
      was_generated: meta?.generated ?? false,
      suggestion: picked,
    });
    void queryClient.invalidateQueries({ queryKey: usernameMetaKey(user.id) });
    onNext();
  }

  const message =
    saveError === "failed"
      ? { tone: "error" as const, text: tField("checkFailed") }
      : saveError
        ? { tone: "error" as const, text: tField(saveError === "cooldown" ? "taken" : saveError) }
        : problem
          ? { tone: "error" as const, text: tField(problem) }
          : availability === "taken"
            ? { tone: "error" as const, text: tField("taken") }
            : availability === "available"
              ? { tone: "ok" as const, text: tField("available") }
              : availability === "checking"
                ? { tone: "muted" as const, text: tField("checking") }
                : availability === "error"
                  ? { tone: "error" as const, text: tField("checkFailed") }
                  : { tone: "muted" as const, text: t("hint") };

  return (
    <StepShell
      title={t("title", { appName: APP_NAME })}
      description={t("description")}
      onBack={onBack}
      footer={
        <>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={updateProfile.isPending}
            onClick={() => onNext()}
            className="w-full sm:w-auto"
          >
            {t("keep", { username: profile.username ?? "" })}
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={updateProfile.isPending || (availability !== "unchanged" && blocked)}
            onClick={() => void next()}
            className="w-full sm:w-auto"
          >
            {updateProfile.isPending ? tActions("saving") : tActions("next")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void next();
        }}
      >
        <FormField id="onboarding-username" label={tField("label")}>
          <div className="relative">
            <AtSignIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
            />
            <Input
              id="onboarding-username"
              value={value}
              maxLength={USERNAME_MAX + 5}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={message.tone === "error" || undefined}
              aria-describedby="onboarding-username-message"
              className="pr-11 pl-9"
              onChange={(event) => {
                setSaveError(null);
                setPicked(false);
                setValue(normalizeUsernameInput(event.target.value));
              }}
            />
            <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2" aria-hidden>
              {availability === "checking" && (
                <LoaderCircleIcon className="size-4 animate-spin text-ink-muted motion-reduce:animate-none" />
              )}
              {(availability === "available" || availability === "unchanged") && (
                <CheckIcon className="size-4 text-green" />
              )}
              {message.tone === "error" && <XIcon className="size-4 text-pink" />}
            </span>
          </div>
          <p
            id="onboarding-username-message"
            aria-live="polite"
            data-testid="onboarding-username-message"
            className={
              message.tone === "error"
                ? "text-xs text-pink"
                : message.tone === "ok"
                  ? "text-xs text-green"
                  : "text-xs text-ink-muted"
            }
          >
            {message.text}
          </p>
        </FormField>
        <UsernameSuggestions
          value={value}
          enabled={availability === "taken" || saveError === "taken"}
          onPick={(name) => {
            setSaveError(null);
            setPicked(true);
            setValue(name);
          }}
        />
      </form>
    </StepShell>
  );
}
