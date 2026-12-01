"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { startPreview } from "@/features/account/preview";
import { useSession } from "@/features/account/queries";
import type { WorkspacePreview } from "@/features/account/workspace";
import { track } from "@/lib/analytics/client";
import { APP_HOME_PATH } from "@/lib/routes";

/** "View as Honza": the owner's app turns into the worker's, read only, from the dashboard on. */
export function useStartPreview() {
  const router = useRouter();
  const { user } = useSession();
  return useCallback(
    (preview: WorkspacePreview) => {
      startPreview({ ...preview, ownerId: user.id });
      track("worker_preview_started", {});
      router.push(APP_HOME_PATH);
    },
    [router, user.id],
  );
}
