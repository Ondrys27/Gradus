"use client";

import { useQuery } from "@tanstack/react-query";
import { contactName } from "@/features/contacts/types";
import { createClient } from "@/lib/supabase/client";
import type { CommentRecord } from "./comment-text";

/**
 * The names of the records a thread points at (contacts, deals, notes), read
 * with the reader's own client: what they may not see stays nameless.
 */
export function useRecordNames(records: readonly CommentRecord[]) {
  const key = [...new Set(records.map((record) => `${record.kind}:${record.id}`))].sort();
  return useQuery({
    queryKey: ["task-collab", "records", key.join(",")],
    enabled: key.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, string>> => {
      const supabase = createClient();
      const ids = (kind: CommentRecord["kind"]) =>
        records.filter((record) => record.kind === kind).map((record) => record.id);
      const out = new Map<string, string>();
      const [contacts, deals, notes] = await Promise.all([
        ids("contact").length
          ? supabase
              .from("contacts")
              .select("id, company_name, first_name, last_name")
              .in("id", ids("contact"))
          : Promise.resolve({ data: [] }),
        ids("deal").length
          ? supabase.from("deals").select("id, title").in("id", ids("deal"))
          : Promise.resolve({ data: [] }),
        ids("note").length
          ? supabase.from("notes").select("id, title").in("id", ids("note")).is("deleted_at", null)
          : Promise.resolve({ data: [] }),
      ]);
      for (const row of contacts.data ?? []) out.set(`contact:${row.id}`, contactName(row));
      for (const row of deals.data ?? []) out.set(`deal:${row.id}`, row.title);
      for (const row of notes.data ?? []) out.set(`note:${row.id}`, row.title || "…");
      return out;
    },
  });
}
