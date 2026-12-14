"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { BriefcaseBusinessIcon, GlobeIcon, MailIcon, PhoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useUserSettings } from "@/features/account/queries";
import { WebEmailBadge } from "@/features/contacts/emails/ui";
import { websiteHref } from "@/features/contacts/schemas";
import {
  contactName,
  contactPerson,
  type ContactListItem,
  type ContactOpenDeal,
} from "@/features/contacts/types";
import { formatPhone, telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { TRANSITION } from "@/lib/motion";

type Props = {
  contacts: ContactListItem[];
  openId: string | null;
  onOpen: (contact: ContactListItem) => void;
  /** The open deal of a contact, linked from its row so it is not made twice. */
  deals: Record<string, ContactOpenDeal>;
};

/** Company, a phone that dials on tap and the website. A contact moved away slides out. */
export function CallList({ contacts, openId, onOpen, deals }: Props) {
  const t = useTranslations("coldCalling.list");
  const country = useUserSettings().country_code;
  return (
    <ul data-stagger="" className="flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {contacts.map((contact) => {
          const name = contactName(contact);
          const detail = [contactPerson(contact), contact.city].filter(Boolean).join(" · ");
          const deal = deals[contact.id];
          return (
            <motion.li
              key={contact.id}
              layout="position"
              exit={{ opacity: 0, x: 48, transition: TRANSITION.exit }}
              className={cn(
                "relative flex items-center gap-2 rounded-card border bg-surface py-2 pr-2 pl-4 transition-colors",
                openId === contact.id ? "border-violet/60" : "border-line hover:border-line-strong",
              )}
            >
              <button
                type="button"
                data-tutorial="call-contact"
                onClick={() => onOpen(contact)}
                className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-3 focus-visible:after:ring-violet/40"
              >
                <span className="truncate font-medium text-ink">{name}</span>
                {detail && <span className="truncate text-xs text-ink-muted">{detail}</span>}
                {contact.email && (
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
                    <span className="truncate">{contact.email}</span>
                    <WebEmailBadge source={contact.email_source} />
                  </span>
                )}
              </button>
              {deal && (
                <Link
                  href={`/app/pipeline?deal=${deal.id}`}
                  aria-label={t("deal", { title: deal.title })}
                  title={deal.title}
                  className="relative inline-flex min-h-11 min-w-11 max-w-40 shrink-0 items-center justify-center gap-1.5 rounded-full border border-violet/30 px-3 text-xs font-medium text-violet outline-none hover:bg-violet/10 focus-visible:ring-3 focus-visible:ring-violet/40"
                >
                  <BriefcaseBusinessIcon aria-hidden className="size-4 shrink-0" />
                  <span className="hidden truncate sm:inline">{t("dealShort")}</span>
                </Link>
              )}
              {/* Above the row button so a tap dials instead of opening the panel. */}
              {contact.phone && (
                <a
                  href={telHref(contact.phone, country)}
                  aria-label={t("call", { name })}
                  className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-teal/30 px-3 text-sm text-teal tabular-nums outline-none hover:bg-teal/10 focus-visible:ring-3 focus-visible:ring-teal/40"
                >
                  <PhoneIcon aria-hidden className="size-4" />
                  <span className="hidden sm:inline">{formatPhone(contact.phone, country)}</span>
                </a>
              )}
              {contact.email && (
                <a
                  href={`mailto:${contact.email}`}
                  aria-label={t("email", { name })}
                  title={contact.email}
                  className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-soft outline-none hover:text-violet focus-visible:ring-3 focus-visible:ring-violet/40"
                >
                  <MailIcon aria-hidden className="size-4" />
                </a>
              )}
              {contact.website && (
                <a
                  href={websiteHref(contact.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("website", { name })}
                  className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-soft outline-none hover:text-violet focus-visible:ring-3 focus-visible:ring-violet/40"
                >
                  <GlobeIcon aria-hidden className="size-4" />
                </a>
              )}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
