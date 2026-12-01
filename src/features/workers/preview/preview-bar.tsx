"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EyeIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { armPreviewGuard, stopPreview, usePreview } from "@/features/account/preview";
import { useSession } from "@/features/account/queries";
import { track } from "@/lib/analytics/client";
import { COMPANY_PATH } from "@/lib/routes";

/**
 * The unmistakable strip on top while the owner looks through a worker's eyes
 * ("View as Honza", 32.1): whose view it is, that nothing can be changed, and
 * the way back to the person's rights. It also arms the browser's guard that
 * refuses every write for as long as the preview runs.
 */
export function PreviewBar() {
  const t = useTranslations("workers.preview");
  const router = useRouter();
  const { user, worker } = useSession();
  const preview = usePreview(worker ? null : user.id);

  useEffect(() => {
    armPreviewGuard(preview !== null);
    return () => armPreviewGuard(false);
  }, [preview]);

  if (!preview) return null;

  function end() {
    if (!preview) return;
    const workerId = preview.workerId;
    stopPreview();
    track("worker_preview_ended", {});
    router.push(`${COMPANY_PATH}?worker=${encodeURIComponent(workerId)}&wtab=rights`);
  }

  return (
    <div
      role="status"
      data-testid="preview-bar"
      data-capture-ignore=""
      className="relative z-nav flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 border-b border-violet/50 bg-violet px-4 py-2 text-sm text-canvas pt-[max(--spacing(2),env(safe-area-inset-top))]"
    >
      <EyeIcon aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{t("title", { name: preview.name })}</span>{" "}
        <span className="opacity-90">{t("hint")}</span>
      </p>
      <button
        type="button"
        onClick={end}
        data-testid="preview-end"
        className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-canvas/15 px-3 font-medium outline-none hover:bg-canvas/25 focus-visible:ring-3 focus-visible:ring-canvas/50 mouse:min-h-8"
      >
        <XIcon aria-hidden className="size-4" />
        {t("end")}
      </button>
    </div>
  );
}
