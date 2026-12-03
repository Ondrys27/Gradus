"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { useProfile, useSession, useUpdateProfile } from "@/features/account/queries";
import { DISPLAY_NAME_MAX } from "@/features/auth/schemas";
import { useSaveMarks } from "@/features/settings/save-state";
import { SettingRow } from "@/features/settings/ui";
import { formatDate } from "@/lib/format";
import { track } from "@/lib/analytics/client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { normalizeUsernameInput, USERNAME_MAX, usernameProblem, usernameUnlocksAt } from "./username";
import {
  usernameMetaKey,
  usernameSaveProblem,
  useUsernameAvailability,
  useUsernameMeta,
} from "./username-queries";
import { UsernameSuggestions } from "./username-suggestions";

/** Commits on Enter (by leaving the field) and on leaving it. */
function commitKeys(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter") {
    event.preventDefault();
    event.currentTarget.blur();
  }
}

/**
 * Settings → Account: the display name and the username, each saved on its
 * own when the field is left (or Enter), with a quiet "Saved" by the label.
 */
export function ProfileFields() {
  const t = useTranslations("profile.details");
  const profile = useProfile();
  const { user } = useSession();
  const updateProfile = useUpdateProfile();
  const marks = useSaveMarks();
  const usernameMeta = useUsernameMeta(user.id);
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  useEffect(() => setDisplayName(profile.display_name ?? ""), [profile.display_name]);
  function commitDisplayName() {
    const next = displayName.trim() || null;
    if (next === (profile.display_name ?? null)) {
      setDisplayName(profile.display_name ?? "");
      return;
    }
    void marks.run(["display_name"], () => updateProfile.mutateAsync({ display_name: next }));
  }

  const [username, setUsername] = useState(profile.username ?? "");
  const [usernameSaveError, setUsernameSaveError] = useState<
    "taken" | "cooldown" | "notAllowed" | null
  >(null);
  const format = useFormatSettings();
  // One change in 30 days (28.1); the database stamps it and refuses earlier ones.
  const unlocksAt = usernameUnlocksAt(profile.username_changed_at, new Date());
  useEffect(() => setUsername(profile.username ?? ""), [profile.username]);
  const availability = useUsernameAvailability(username, profile.username);
  // Every account has a username (34.4): an empty field means "too short", never "none".
  const problem = usernameProblem(username);
  async function commitUsername(value = username, suggestion = false) {
    if (value === (profile.username ?? "")) return;
    // Not sendable: an invalid or taken name stays in the field with its message.
    // A name still being checked is sent anyway (leaving the field right after
    // typing must not drop it); the unique index answers "taken" just the same.
    if (usernameProblem(value) !== null || (value === username && availability === "taken")) return;
    setUsernameSaveError(null);
    const wasGenerated = usernameMeta?.generated ?? false;
    let kept = false;
    const ok = await marks.run(["username"], () =>
      updateProfile.mutateAsync({ username: value }).catch((error: { code?: string; message?: string }) => {
        const saveProblem = usernameSaveProblem(error);
        if (saveProblem) {
          kept = true;
          setUsernameSaveError(saveProblem);
        }
        throw error;
      }),
    );
    if (ok) {
      track("username_changed", { from: "settings", was_generated: wasGenerated, suggestion });
      // The database now counts it as chosen (and the notice as said).
      void queryClient.invalidateQueries({ queryKey: usernameMetaKey(user.id) });
    }
    // A name somebody took meanwhile stays in the field with its message; any other failure reverts.
    if (!ok && !kept) setUsername(profile.username ?? "");
  }

  const usernameMessage =
    unlocksAt && availability === "unchanged"
      ? { tone: "muted", text: t("username.locked", { date: formatDate(unlocksAt, format) }) }
      : usernameSaveError === "cooldown"
        ? {
            tone: "error",
            text: t("username.locked", { date: formatDate(unlocksAt ?? new Date(), format) }),
          }
        : (availability === "invalid" || availability === "empty") && problem
      ? { tone: "error", text: t(`username.${problem}`) }
      : usernameSaveError === "notAllowed"
        ? { tone: "error", text: t("username.notAllowed") }
      : availability === "taken" || usernameSaveError === "taken"
        ? { tone: "error", text: t("username.taken") }
        : availability === "available"
          ? { tone: "ok", text: t("username.available") }
          : availability === "checking"
            ? { tone: "muted", text: t("username.checking") }
            : availability === "error"
              ? { tone: "error", text: t("username.checkFailed") }
              : { tone: "muted", text: t("username.hint") };
  const usernameInvalid = usernameMessage.tone === "error";

  return (
    <>
      <SettingRow
        id="settings-display-name"
        label={t("displayName")}
        hint={t("displayNameHint")}
        state={marks.stateOf(["display_name"])}
        layout="stack"
      >
        <Input
          id="settings-display-name"
          value={displayName}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="name"
          onChange={(event) => setDisplayName(event.target.value)}
          onBlur={commitDisplayName}
          onKeyDown={commitKeys}
        />
      </SettingRow>

      <SettingRow
        id="settings-username"
        label={t("username.label")}
        hint={
          <span
            id="settings-username-message"
            aria-live="polite"
            className={
              usernameMessage.tone === "error"
                ? "text-pink"
                : usernameMessage.tone === "ok"
                  ? "text-green"
                  : undefined
            }
          >
            {usernameMessage.text}
          </span>
        }
        state={marks.stateOf(["username"])}
        layout="stack"
      >
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
          >
            @
          </span>
          <Input
            id="settings-username"
            value={username}
            maxLength={USERNAME_MAX + 5}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={usernameInvalid || undefined}
            readOnly={Boolean(unlocksAt)}
            aria-describedby="settings-username-message"
            className="pr-11 pl-8"
            onChange={(event) => {
              setUsernameSaveError(null);
              setUsername(normalizeUsernameInput(event.target.value));
            }}
            onBlur={() => void commitUsername()}
            onKeyDown={commitKeys}
          />
          <span
            className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2"
            aria-hidden
          >
            {availability === "checking" && (
              <LoaderCircleIcon className="size-4 animate-spin text-ink-muted motion-reduce:animate-none" />
            )}
            {availability === "available" && <CheckIcon className="size-4 text-green" />}
            {(availability === "taken" || availability === "invalid") && (
              <XIcon className="size-4 text-pink" />
            )}
          </span>
        </div>
        <UsernameSuggestions
          value={username}
          enabled={availability === "taken" || usernameSaveError === "taken"}
          onPick={(name) => {
            setUsernameSaveError(null);
            setUsername(name);
            void commitUsername(name, true);
          }}
        />
      </SettingRow>
    </>
  );
}
