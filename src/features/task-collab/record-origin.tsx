"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { ViaBadge } from "./via-badge";

/**
 * Where a record came from (34.2), for a detail that does not read it with
 * the rest: a contact, a deal, an event, a note. "through Claude" / "through
 * Grady", nothing for what was made in the app. Read with the user's own
 * client; a read that fails (before the migration) shows nothing.
 */
export type OriginTable = "deals" | "contacts" | "calendar_events" | "notes";

export function RecordOrigin({
  table,
  id,
  className,
}: {
  table: OriginTable;
  id: string;
  className?: string;
}) {
  const origin = useQuery({
    queryKey: ["record-origin", table, id],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from(table)
        .select("created_via, created_via_client")
        .eq("id", id)
        .maybeSingle();
      if (error) return null;
      return data as { created_via: string; created_via_client: string | null } | null;
    },
  });
  if (!origin.data) return null;
  return (
    <ViaBadge
      via={origin.data.created_via}
      client={origin.data.created_via_client}
      className={className}
    />
  );
}
