"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useFormatSettings } from "@/lib/use-format-settings";
import { buildOfferDocument, type OfferDocText, type OfferDocument, type OfferDocumentInput } from "./model";

/** The document for a preview, in the interface language and the user's formats. */
export function useOfferDocument(input: OfferDocumentInput | null): OfferDocument | null {
  const t = useTranslations("offers.document");
  const settings = useFormatSettings();
  return useMemo(() => {
    if (!input) return null;
    const text: OfferDocText = (key, values) => t(key as never, values as never);
    return buildOfferDocument(input, text, settings);
  }, [input, t, settings]);
}
