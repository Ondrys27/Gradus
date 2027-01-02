"use client";

import { useEffect, useState } from "react";
import {
  CURRENCY_PARAMS,
  GEO_CURRENCY_COOKIE,
  PICKED_CURRENCY_KEY,
  pageCurrency,
  readCookie,
  USER_CURRENCY_COOKIE,
  visitorCurrency,
} from "@/features/currency/visitor-currency";

function readPicked(): string | null {
  try {
    return window.localStorage.getItem(PICKED_CURRENCY_KEY);
  } catch {
    return null;
  }
}

/**
 * The currency the prices on the website are shown in. The server renders
 * the page's currency; after hydration the visitor's own takes over
 * (visitorCurrency: the address, their pick, their account's, their
 * country's, else the page's). `pick` remembers a choice on the device.
 */
export function useVisitorCurrency(locale: string): [string, (code: string) => void] {
  const [currency, setCurrency] = useState(() => pageCurrency(locale));
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const param = CURRENCY_PARAMS.map((name) => params.get(name)).find(Boolean) ?? null;
    setCurrency(
      visitorCurrency(locale, {
        param,
        picked: readPicked(),
        user: readCookie(document.cookie, USER_CURRENCY_COOKIE),
        geo: readCookie(document.cookie, GEO_CURRENCY_COOKIE),
      }),
    );
  }, [locale]);

  function pick(code: string) {
    setCurrency(code);
    try {
      window.localStorage.setItem(PICKED_CURRENCY_KEY, code);
    } catch {
      // Private mode: the pick lasts until the page is left.
    }
  }

  return [currency, pick];
}
