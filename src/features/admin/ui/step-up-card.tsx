"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { KeyRoundIcon } from "lucide-react";
import { CodeStep } from "../admin-login";
import { stepUpAdminCode } from "../server/login-actions";

/**
 * On a trusted device (step 32.4) the sensitive actions want the code: the
 * Administrators section, publishing plans, payouts, the security switch.
 * The code lifts this session to the full sign-in and the page reloads.
 */
export function StepUpCard({ reason }: { reason: string }) {
  const t = useTranslations("admin.security.stepUp");
  const router = useRouter();
  return (
    <section
      className="flex flex-col gap-4 rounded-2xl border border-gold/40 bg-gold/5 p-5"
      data-testid="admin-step-up"
      aria-labelledby="admin-step-up-title"
    >
      <header className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
          <KeyRoundIcon aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id="admin-step-up-title" className="text-base font-semibold text-ink">
            {t("title")}
          </h2>
          <p className="text-sm text-ink-soft">{reason}</p>
        </div>
      </header>
      <CodeStep
        submitLabel={t("submit")}
        onSubmit={(code) => stepUpAdminCode({ code })}
        onDone={() => router.refresh()}
        onRestart={() => window.location.reload()}
      />
    </section>
  );
}
