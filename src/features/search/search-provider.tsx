"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { track } from "@/lib/analytics/client";
import { whenIdle } from "@/lib/idle";

const loadPalette = () => import("./search-palette");

/**
 * The search window is not part of the first load (35.1): its code comes
 * once the browser is idle, so ⌘K still opens it at once.
 */
const SearchPalette = dynamic(() => loadPalette().then((module) => module.SearchPalette), {
  ssr: false,
});

type SearchContextValue = { open: boolean; setOpen: (open: boolean) => void };

const SearchContext = createContext<SearchContextValue | null>(null);

export function useSearchPalette(): SearchContextValue {
  const value = useContext(SearchContext);
  if (!value) throw new Error("useSearchPalette must be used inside <SearchProvider>");
  return value;
}

/** ⌘K on a Mac, Ctrl+K elsewhere, from anywhere in the app. */
export function isSearchShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
) {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

/** Holds the search window's open state and listens for the shortcut. */
export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  openRef.current = open;
  // Opening by a click (the triggers call this); closing is not an event.
  const setOpen = useCallback((next: boolean) => {
    if (next && !openRef.current) track("search_opened", { via: "click" });
    setOpenState(next);
  }, []);
  // An error page closes the window (it would cover the error page's buttons).
  const close = useCallback(() => setOpenState(false), []);
  useCloseOnErrorScreen(close);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isSearchShortcut(event) || event.repeat) return;
      event.preventDefault();
      if (!openRef.current) track("search_opened", { via: "shortcut" });
      setOpenState((current) => !current);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Mounted from the first opening on, so closing still animates.
  const [used, setUsed] = useState(false);
  if (open && !used) setUsed(true);
  useEffect(() => whenIdle(loadPalette), []);

  const value = useMemo(() => ({ open, setOpen }), [open, setOpen]);
  return (
    <SearchContext.Provider value={value}>
      {children}
      {used && <SearchPalette open={open} onOpenChange={setOpen} />}
    </SearchContext.Provider>
  );
}
