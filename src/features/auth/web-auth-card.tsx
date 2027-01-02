import type { ReactNode } from "react";
import { HEADLINE, LEAD, WRAP } from "@/features/marketing/web";
import { cn } from "@/lib/utils";

/**
 * The sign-in pages in the website's look: the headline straight on the
 * paper, the form in the website's card (ink frame, hard shadow). One column
 * on phones, headline beside the card from lg up. `data-web-form` gives the
 * fields inside the same ink frame (globals.css).
 */
export function WebAuthCard({
  title,
  description,
  footer,
  children,
}: {
  title: string;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        WRAP,
        "grid flex-1 content-start items-start gap-8 pt-6 pb-20 sm:gap-10 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16 lg:pt-16 lg:pb-28",
      )}
    >
      <header className="flex min-w-0 flex-col gap-5 lg:gap-7">
        <h1 className={HEADLINE}>{title}</h1>
        {description && <p className={cn(LEAD, "max-w-[30rem]")}>{description}</p>}
      </header>
      <div className="flex w-full min-w-0 max-w-[30rem] flex-col gap-7">
        <WebAuthPanel>{children}</WebAuthPanel>
        {footer && <p className="text-base text-ink-soft">{footer}</p>}
      </div>
    </div>
  );
}

/** The website's card on its own. */
export function WebAuthPanel({ children }: { children: ReactNode }) {
  return (
    <div
      data-web-form=""
      className="mr-1.5 flex flex-col rounded-[1.25rem] border-2 border-ink bg-surface p-5 text-ink shadow-[6px_6px_0_0_var(--color-ink)] sm:mr-2.5 sm:p-8 sm:shadow-[10px_10px_0_0_var(--color-ink)]"
    >
      {children}
    </div>
  );
}
