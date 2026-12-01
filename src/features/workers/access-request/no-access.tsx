"use client";

import { useState } from "react";
import Link from "next/link";
import { LockKeyholeIcon, SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { track } from "@/lib/analytics/client";
import { APP_HOME_PATH } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import type { RequestableSection } from "./sections";

type State = "idle" | "sending" | "sent" | "already" | "failed";

/**
 * A worker on a page of a section they do not have (32.1): instead of being
 * sent away, they read why and may ask the owner with one click; the owner
 * gets it in the bell with "Allow". While the owner looks through a worker's
 * eyes ("View as"), the same page shows, without sending anything.
 */
export function NoAccess({ section }: { section: RequestableSection }) {
  const t = useTranslations("workers.accessRequest");
  const { spaceId, spaces } = useSession();
  const workspace = useWorkspace();
  const [state, setState] = useState<State>("idle");
  const owner =
    spaces.find((space) => space.spaceId === spaceId)?.ownerName?.trim() || t("ownerFallback");
  const previewing = Boolean(workspace.preview);

  async function ask() {
    setState("sending");
    const { data, error } = await createClient().rpc("section_access_request", {
      _section: section,
    });
    if (error) {
      setState("failed");
      return;
    }
    setState(data ? "sent" : "already");
    if (data) track("section_access_requested", { section });
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 py-8" data-testid="no-access" data-section={section}>
      <EmptyState
        icon={<LockKeyholeIcon aria-hidden />}
        title={t("title")}
        description={
          state === "sent"
            ? t("sent", { owner })
            : state === "already"
              ? t("already", { owner })
              : previewing
                ? t("previewHint")
                : t("description", { owner })
        }
        action={
          state === "sent" || state === "already" ? undefined : (
            <Button
              type="button"
              data-testid="no-access-ask"
              disabled={previewing || state === "sending"}
              onClick={() => void ask()}
            >
              <SendIcon aria-hidden data-icon="inline-start" />
              {t("ask")}
            </Button>
          )
        }
        secondary={
          <Link href={APP_HOME_PATH} className={buttonVariants({ variant: "ghost" })}>
            {t("home")}
          </Link>
        }
      />
      {state === "failed" && <FormAlert>{t("failed")}</FormAlert>}
    </div>
  );
}
