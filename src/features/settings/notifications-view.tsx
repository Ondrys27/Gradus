"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useSession } from "@/features/account/queries";
import {
  DEFAULT_EMAIL_PREFS,
  EMAIL_MODES,
  emailModeOf,
  type EmailMode,
  type EmailPrefs,
} from "@/features/task-collab/notify-logic";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";
import { ChoiceGrid, ChoiceTile, SettingRow, SettingsPage, SettingsSection } from "./ui";

/**
 * Settings → Notifications (34.2): the bell always tells about tasks; e-mail
 * as the person chooses, for mentions (at once by default) and for the rest
 * (a morning digest by default, the e-mail limit, docs/emaily.md): at once ·
 * a daily digest · off. Read and saved on their own (not with the settings
 * the app loads at start), so a page before the migration still works.
 */

const prefsKey = (userId: string) => ["settings", userId, "task-email-prefs"] as const;

function usePrefs() {
  const { user } = useSession();
  return useQuery({
    queryKey: prefsKey(user.id),
    queryFn: async (): Promise<EmailPrefs> => {
      const { data, error } = await createClient()
        .from("user_settings")
        .select("task_email_mentions, task_email_other")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return {
        mentions: emailModeOf(data?.task_email_mentions, DEFAULT_EMAIL_PREFS.mentions),
        other: emailModeOf(data?.task_email_other, DEFAULT_EMAIL_PREFS.other),
      };
    },
  });
}

function useSavePrefs() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (next: EmailPrefs) => {
      const { error } = await createClient()
        .from("user_settings")
        .update({ task_email_mentions: next.mentions, task_email_other: next.other })
        .eq("user_id", user.id);
      if (error) throw error;
      track("task_notifications_saved", { mentions: next.mentions, other: next.other });
      return next;
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: prefsKey(user.id) });
      const previous = queryClient.getQueryData<EmailPrefs>(prefsKey(user.id));
      queryClient.setQueryData(prefsKey(user.id), next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(prefsKey(user.id), context.previous);
    },
  });
}

export function NotificationsView() {
  const t = useTranslations("settings");
  const tn = useTranslations("settings.notifications");
  const prefs = usePrefs();
  const save = useSavePrefs();
  const current = prefs.data ?? DEFAULT_EMAIL_PREFS;
  const state = save.isPending
    ? "saving"
    : save.isError
      ? "failed"
      : save.isSuccess
        ? "saved"
        : null;

  function choose(category: keyof EmailPrefs, mode: EmailMode) {
    save.mutate({ ...current, [category]: mode });
  }

  return (
    <SettingsPage
      title={t("groups.notifications.title")}
      description={t("groups.notifications.description")}
    >
      <SettingsSection
        id="settings-task-emails"
        title={tn("title")}
        description={tn("description")}
      >
        {(["mentions", "other"] as const).map((category) => (
          <SettingRow
            key={category}
            id={`settings-task-email-${category}`}
            label={tn(`${category}.label`)}
            hint={tn(`${category}.hint`)}
            state={state}
            group
            layout="stack"
          >
            <ChoiceGrid
              id={`settings-task-email-${category}`}
              label={tn(`${category}.label`)}
              columns={3}
            >
              {EMAIL_MODES.map((mode) => (
                <ChoiceTile
                  key={mode}
                  id={`settings-task-email-${category}-${mode}`}
                  checked={current[category] === mode}
                  disabled={prefs.isPending}
                  onSelect={() => choose(category, mode)}
                  title={tn(`modes.${mode}`)}
                  description={tn(`modes.${mode}Hint`)}
                />
              ))}
            </ChoiceGrid>
          </SettingRow>
        ))}
      </SettingsSection>
    </SettingsPage>
  );
}
