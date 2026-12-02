"use client";

import { Fragment, useMemo } from "react";
import { ContactIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { parseEntry, type Inline } from "./entry-text";

/**
 * The text of an entry as it reads: paragraphs with their line breaks,
 * bullets, bold, links (opened outside the app), a colleague as "@Jana" and a
 * contact as a chip that opens the contact. Names are looked up now, so a
 * rename shows; someone unknown reads as a neutral word.
 */
export function EntryTextView({
  text,
  personName,
  contactName,
}: {
  text: string;
  personName: (userId: string) => string | null;
  contactName: (contactId: string) => string | null;
}) {
  const t = useTranslations("pipeline.history");
  const blocks = useMemo(() => parseEntry(text), [text]);

  const inline = (parts: Inline[], key: string) =>
    parts.map((part, index) => {
      const id = `${key}-${index}`;
      switch (part.type) {
        case "text":
          return <Fragment key={id}>{part.text}</Fragment>;
        case "bold":
          return (
            <strong key={id} className="font-semibold text-ink">
              {part.text}
            </strong>
          );
        case "link":
          return (
            <a
              key={id}
              href={part.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-teal underline decoration-teal/40 underline-offset-2 hover:decoration-teal [overflow-wrap:anywhere]"
            >
              {part.text}
            </a>
          );
        case "mention":
          return (
            <span key={id} className="font-medium text-violet">
              @{personName(part.userId) ?? t("someone")}
            </span>
          );
        case "contact": {
          const name = contactName(part.contactId);
          return (
            <Link
              key={id}
              href={`/app/kontakty/${part.contactId}`}
              className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-teal/30 bg-teal/10 px-1.5 align-baseline text-[0.92em] text-ink outline-none hover:border-teal/60 focus-visible:ring-3 focus-visible:ring-teal/40"
            >
              <ContactIcon aria-hidden className="size-3 text-teal" />
              {name ?? t("someContact")}
            </Link>
          );
        }
      }
    });

  return (
    <div className="flex flex-col gap-2 text-[15px] leading-6 text-ink [overflow-wrap:anywhere] mouse:text-sm">
      {blocks.map((block, index) =>
        block.type === "bullets" ? (
          <ul key={index} className="flex list-disc flex-col gap-0.5 pl-5 marker:text-ink-muted">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{inline(item, `${index}-${itemIndex}`)}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {inline(line, `${index}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}
