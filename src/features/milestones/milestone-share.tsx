"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { ShareDialog } from "@/features/notes/sharing/share-dialog";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";
import type { MilestoneRole } from "./queries";
import type { Milestone } from "./types";

export const MILESTONE_ACCESS = ["none", "viewer", "editor"] as const;
export type MilestoneAccess = (typeof MILESTONE_ACCESS)[number];

const defaultKey = (userId: string) => ["milestones", userId, "default-access"] as const;

/** Who sees a new milestone of the owner's company (user_settings.milestone_default_access). */
function useDefaultAccess(enabled: boolean) {
  const { user } = useSession();
  return useQuery({
    queryKey: defaultKey(user.id),
    enabled,
    queryFn: async (): Promise<MilestoneAccess> => {
      const { data, error } = await createClient()
        .from("user_settings")
        .select("milestone_default_access")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      const value = data?.milestone_default_access;
      return value === "none" || value === "editor" ? value : "viewer";
    },
  });
}

function useSetDefaultAccess() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (access: MilestoneAccess) => {
      const { error } = await createClient()
        .from("user_settings")
        .update({ milestone_default_access: access })
        .eq("user_id", user.id);
      if (error) throw error;
      track("milestone_default_access_set", { access });
    },
    onMutate: (access) => queryClient.setQueryData(defaultKey(user.id), access),
    onSettled: () => queryClient.invalidateQueries({ queryKey: defaultKey(user.id) }),
  });
}

/**
 * Sharing a milestone (34.1) in the dialog of notes: the whole company, people
 * and groups, read or edit; the owner of the company also sets who sees a new
 * milestone. Whoever has a task of it assigned sees that task anyway.
 */
export function MilestoneShareDialog({
  milestone,
  role,
  open,
  onClose,
}: {
  milestone: Milestone;
  role: MilestoneRole | null;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("milestones.sharing");
  const workspace = useWorkspace();
  const owner = workspace.role === "owner" && !workspace.preview;
  const defaults = useDefaultAccess(open && owner);
  const setDefault = useSetDefaultAccess();

  return (
    <ShareDialog
      target={
        open
          ? {
              item: { kind: "milestone", id: milestone.id },
              title: milestone.title,
              ownerId: workspace.id,
              role: role?.canShare ? "owner" : "viewer",
              canReshare: false,
            }
          : null
      }
      onClose={onClose}
    >
      {owner && (
        <section className="flex flex-col gap-2 rounded-2xl border border-line p-3">
          <label htmlFor="milestone-default-access" className="text-sm font-medium text-ink">
            {t("defaultLabel")}
          </label>
          <select
            id="milestone-default-access"
            className="field cursor-pointer"
            value={defaults.data ?? "viewer"}
            disabled={defaults.isPending || workspace.readOnly}
            onChange={(event) => setDefault.mutate(event.target.value as MilestoneAccess)}
            data-testid="milestone-default-access"
          >
            {MILESTONE_ACCESS.map((access) => (
              <option key={access} value={access}>
                {t(`default.${access}`)}
              </option>
            ))}
          </select>
          <p className="text-xs text-ink-muted">{t("defaultHint")}</p>
        </section>
      )}
    </ShareDialog>
  );
}
