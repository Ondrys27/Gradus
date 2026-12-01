"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { faqMatches, type PublicFaq } from "./faq";

type Group = { section: string; name: string; items: PublicFaq[] };

/** The published questions by section with a search over questions and answers (no diacritics needed). */
export function HelpSearch({
  groups,
  labels,
}: {
  groups: Group[];
  labels: { search: string; placeholder: string; empty: string; noResults: string; steps: string };
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(
    () =>
      groups
        .map((group) => ({ ...group, items: group.items.filter((item) => faqMatches(item, query)) }))
        .filter((group) => group.items.length > 0),
    [groups, query],
  );

  if (groups.length === 0) return <p className="text-ink-soft">{labels.empty}</p>;

  return (
    <div className="flex flex-col gap-8">
      <label className="relative block">
        <span className="sr-only">{labels.search}</span>
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={labels.placeholder}
          data-testid="help-search"
          className="h-12 w-full rounded-xl border border-line bg-surface pr-4 pl-10 text-base text-ink outline-none placeholder:text-ink-muted focus-visible:border-violet/60 focus-visible:ring-3 focus-visible:ring-violet/25"
        />
      </label>
      {shown.length === 0 && <p className="text-ink-soft">{labels.noResults}</p>}
      {shown.map((group) => (
        <section key={group.section} aria-labelledby={`help-${group.section}`} className="flex flex-col gap-3">
          <h2 id={`help-${group.section}`} className="text-xl font-semibold text-ink">
            {group.name}
          </h2>
          <ul className="flex flex-col gap-2">
            {group.items.map((item) => (
              <li key={item.id}>
                <details
                  className="group rounded-card border border-line bg-surface px-4 py-1 open:pb-4"
                  data-testid="help-question"
                >
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-left font-medium text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/40 [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <ChevronDownIcon
                      aria-hidden
                      className="size-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>
                  <p className="text-ink-soft">{item.answer}</p>
                  {item.steps.length > 0 && (
                    <>
                      <p className="mt-3 text-sm font-semibold text-ink">{labels.steps}</p>
                      <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-ink-soft">
                        {item.steps.map((step, index) => (
                          <li key={index}>{step}</li>
                        ))}
                      </ol>
                    </>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
