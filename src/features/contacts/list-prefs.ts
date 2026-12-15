"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "@/features/account/queries";
import { track } from "@/lib/analytics/client";
import {
  columnDefs,
  hasViewParams,
  isEmptyView,
  parseListView,
  sanitizeView,
  viewKey,
  writeListView,
  type ColumnDef,
  type ListView,
} from "./list-view";
import type { ContactField } from "./types";

/**
 * What a person chose for a table's list is theirs and stays on this device
 * (36.2): sort and filters (also in the address, so a link carries them) and
 * the columns. Per user, per screen and per table; nothing of it changes the
 * table itself.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith("gradus.")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

const memory = new Map<string, string>();

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Blocked storage: the choice holds for this tab only.
  }
  listeners.forEach((listener) => listener());
}

function useStored(key: string): string {
  return useSyncExternalStore(
    subscribe,
    () => memory.get(key) ?? read(key),
    () => "",
  );
}

export type ContactViewScope = "contacts" | "calling" | "picker";

/** Serialized view: the same words as the address, without anything else. */
function viewToText(view: ListView): string {
  return writeListView(new URLSearchParams(), view).toString();
}

export type ContactViewState = {
  /** The view in force: the address, else what this person last chose for the table. */
  view: ListView;
  setView: (next: ListView) => void;
  /** A table to start from: the saved view is applied to the address. */
  defs: ColumnDef[];
};

/**
 * The sort and filters of a list. The address carries them (a link can be
 * sent); without any in the address the saved ones of this person apply and
 * are written into it. `fields`: the table's fields once they are loaded
 * (null until then, so a filter on one is not dropped while they load).
 */
export function useContactView(
  scope: ContactViewScope,
  tableId: string | null,
  fields: readonly ContactField[] | null,
): ContactViewState {
  const { user } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const key = `gradus.${scope}.view.${user.id}.${viewKey(tableId)}`;
  const savedText = useStored(key);
  const saved = useMemo(() => parseListView(new URLSearchParams(savedText)), [savedText]);
  const inAddress = hasViewParams(searchParams);
  const defs = useMemo(() => columnDefs(fields ?? []), [fields]);

  const raw = inAddress ? parseListView(searchParams) : saved;
  // Until the fields are known a filter on one of them is kept as it is.
  const view = fields ? sanitizeView(raw, defs) : raw;

  // A saved view goes into the address, so what is on the screen can be sent.
  useEffect(() => {
    if (inAddress || isEmptyView(saved)) return;
    const next = writeListView(new URLSearchParams(searchParams.toString()), saved).toString();
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [inAddress, saved, searchParams, pathname, router]);

  const setView = useCallback(
    (next: ListView) => {
      const was = viewToText(view);
      const kind = isEmptyView(next)
        ? "clear"
        : writeListView(new URLSearchParams(), { ...view, sort: next.sort }).toString() === viewToText(next)
          ? "sort"
          : JSON.stringify(view.quick) !== JSON.stringify(next.quick)
            ? "quick"
            : "filter";
      if (was !== viewToText(next)) {
        track("contact_view_changed", {
          kind,
          where: scope === "calling" ? "calling" : "contacts",
          conditions: next.conds.length,
        });
      }
      write(key, viewToText(next));
      const query = writeListView(new URLSearchParams(searchParams.toString()), next).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [key, view, scope, searchParams, pathname, router],
  );

  return { view, setView, defs };
}

/** The columns of a table's list: keys in the order shown ("name" is always first). */
export function useContactColumns(
  scope: ContactViewScope,
  tableId: string | null,
  defs: readonly ColumnDef[],
  defaults: readonly string[],
): { columns: ColumnDef[]; keys: string[]; setKeys: (keys: string[]) => void; isDefault: boolean } {
  const { user } = useSession();
  const key = `gradus.${scope}.columns.${user.id}.${viewKey(tableId)}`;
  const text = useStored(key);
  const byKey = useMemo(() => new Map(defs.map((def) => [def.key, def])), [defs]);
  const keys = useMemo(() => {
    let chosen: string[] | null = null;
    try {
      const parsed: unknown = text ? JSON.parse(text) : null;
      if (Array.isArray(parsed)) chosen = parsed.filter((item): item is string => typeof item === "string");
    } catch {
      chosen = null;
    }
    const wanted = chosen ?? [...defaults];
    // Fields of other tables, or deleted since, are not columns here.
    const known = wanted.filter((item, index) => byKey.has(item) && wanted.indexOf(item) === index);
    return ["name", ...known.filter((item) => item !== "name")];
  }, [text, defaults, byKey]);
  const columns = useMemo(
    () => keys.flatMap((item) => (byKey.has(item) ? [byKey.get(item)!] : [])),
    [keys, byKey],
  );
  const setKeys = useCallback(
    (next: string[]) => {
      track("contact_view_changed", { kind: "columns", where: scope === "calling" ? "calling" : "contacts", conditions: 0 });
      write(key, JSON.stringify(next.filter((item) => item !== "name")));
    },
    [key, scope],
  );
  return { columns, keys, setKeys, isDefault: text === "" };
}
