import type { ReactNode } from "react";
import { IntlProvider } from "@/components/intl-provider";
import { Providers } from "@/components/providers";
import { RootDocument } from "@/components/root-document";
import { pickMessages } from "@/i18n/pick-messages";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { DEFAULT_THEME } from "@/lib/themes";
import type { OfferLocale } from "../types";

/** Texts the client's page needs; nothing of the app. */
const CLIENT_MESSAGES = ["offers.public", "offers.document", "common"] as const;
const MESSAGES = { cs, en } as const;

/**
 * Root of the client's page of an offer (36.4): the offer's language, the
 * default theme, no session read and nothing stored. The page belongs to the
 * company that sent the offer, so nothing on it names the app.
 */
export function OfferRoot({ locale, children }: { locale: OfferLocale; children: ReactNode }) {
  return (
    <RootDocument lang={locale} theme={DEFAULT_THEME} backdrop="plain">
      <IntlProvider locale={locale} messages={pickMessages(MESSAGES[locale], CLIENT_MESSAGES)} timeZone="UTC">
        <Providers>{children}</Providers>
      </IntlProvider>
    </RootDocument>
  );
}
