"use client";

import { useQuery } from "@tanstack/react-query";
import { MessageCircleQuestionIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { track } from "@/lib/analytics/client";
import type { GuideSection } from "../ui-map/types";
import { guide } from "./guide-store";
import type { GuideFaqResponse } from "./protocol";

/**
 * "People often ask" (32.3) under the question field of the "?": the
 * questions of the section an administrator published, each opening its
 * answer at once (no model, steps already checked against the person's
 * rights). Nothing while there are none.
 */
export function FaqList({ section }: { section: GuideSection }) {
  const t = useTranslations("tutorial.guide.faq");
  const query = useQuery({
    queryKey: ["guide", "faq", section],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<GuideFaqResponse> => {
      const response = await fetch(`/api/guide/faq?section=${encodeURIComponent(section)}`);
      if (!response.ok) return { items: [] };
      return (await response.json()) as GuideFaqResponse;
    },
  });
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3" data-testid="guide-faq">
      <p className="micro-label">{t("title")}</p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              data-testid="guide-faq-item"
              onClick={() => {
                track("guide_faq_opened", { section });
                const id = guide.answerStarted(item.question, section, "menu");
                guide.answerArrived(id, { status: "done", plan: item.plan, rateToken: null });
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-ink-soft outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-teal/50 mouse:min-h-8"
            >
              <MessageCircleQuestionIcon aria-hidden className="size-4 shrink-0 text-teal" />
              <span className="min-w-0 flex-1">{item.question}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
