import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { contactsIn, mentionsIn } from "./entry-text";
import type { EntryFile } from "./entries";

/**
 * Writing into a deal's history (33.1), shared by the app's server actions and
 * Grady's tool, always with the person's own client: the row policies decide
 * who sees the deal and who may write into it, the database stamps the author,
 * edits and the last activity of the deal. The space of a row is the deal's.
 */

type Db = SupabaseClient<Database>;

export const DEAL_ENTRY_COLUMNS =
  "id, deal_id, contact_id, type, content, occurred_at, created_at, edited_at, actor_id, attachments, created_via, created_via_client" as const;

export type DealEntryRow = Pick<
  Database["public"]["Tables"]["contact_activities"]["Row"],
  | "id"
  | "deal_id"
  | "contact_id"
  | "type"
  | "content"
  | "occurred_at"
  | "created_at"
  | "edited_at"
  | "actor_id"
  | "attachments"
> &
  /** Where it came from (34.2): app | grady | mcp; absent in older reads. */
  Partial<
    Pick<
      Database["public"]["Tables"]["contact_activities"]["Row"],
      "created_via" | "created_via_client"
    >
  >;

export class DealEntryError extends Error {
  constructor(
    readonly code:
      "notFound" | "forbidden" | "readOnly" | "future" | "empty" | "contactNotOnDeal" | "invalid",
  ) {
    super(code);
  }
}

/** The deal as the person sees it (RLS), with its space; null when out of sight. */
export async function readEntryDeal(
  db: Db,
  dealId: string,
): Promise<{ id: string; user_id: string; title: string } | null> {
  const { data, error } = await db
    .from("deals")
    .select("id, user_id, title")
    .eq("id", dealId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw error;
  return data ?? null;
}

/** A database refusal as the code the screens and Grady understand. */
export function entryErrorOf(error: { code?: string; message?: string } | null): DealEntryError {
  const text = `${error?.message ?? ""}`;
  if (/read_only/.test(text)) return new DealEntryError("readOnly");
  if (/occurred_in_future/.test(text)) return new DealEntryError("future");
  if (/deal_entry_empty/.test(text)) return new DealEntryError("empty");
  if (
    /row-level security|insufficient_privilege|deal_entry_moved/.test(text) ||
    error?.code === "42501"
  ) {
    return new DealEntryError("forbidden");
  }
  return new DealEntryError("invalid");
}

export type NewDealEntry = {
  /** Made in the browser, so a second Enter or a retry never writes it twice. */
  id?: string;
  dealId: string;
  type: Database["public"]["Enums"]["contact_activity_type"];
  content: string;
  occurredAt?: string | null;
  /** Written from a contact (or naming one for Grady): it shows in the contact's history. */
  contactId?: string | null;
  files?: EntryFile[];
};

/** Whether a contact is on the deal (a contact of another deal is never linked). */
async function contactOnDeal(db: Db, dealId: string, contactId: string): Promise<boolean> {
  const { data, error } = await db
    .from("deal_contacts")
    .select("contact_id")
    .eq("deal_id", dealId)
    .eq("contact_id", contactId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw error;
  return Boolean(data);
}

/** Writes one entry; the same id again returns the entry already written. */
export async function addDealEntry(
  db: Db,
  input: NewDealEntry,
  now: Date = new Date(),
): Promise<{ row: DealEntryRow; repeated: boolean; spaceId: string; title: string }> {
  const deal = await readEntryDeal(db, input.dealId);
  if (!deal) throw new DealEntryError("notFound");
  if (input.id) {
    const { data } = await db
      .from("contact_activities")
      .select(DEAL_ENTRY_COLUMNS)
      .eq("id", input.id)
      .maybeSingle();
    if (data) return { row: data, repeated: true, spaceId: deal.user_id, title: deal.title };
  }
  const content = input.content.trim();
  const files = input.files ?? [];
  if (!content && files.length === 0) throw new DealEntryError("empty");
  const occurred = input.occurredAt ?? now.toISOString();
  if (Date.parse(occurred) > now.getTime() + 60_000) throw new DealEntryError("future");
  if (input.contactId && !(await contactOnDeal(db, deal.id, input.contactId))) {
    throw new DealEntryError("contactNotOnDeal");
  }
  const { data, error } = await db
    .from("contact_activities")
    .insert({
      ...(input.id ? { id: input.id } : {}),
      user_id: deal.user_id,
      deal_id: deal.id,
      contact_id: input.contactId ?? null,
      type: input.type,
      content,
      occurred_at: occurred,
      attachments: files as unknown as NonNullable<Json>,
    })
    .select(DEAL_ENTRY_COLUMNS)
    .single();
  if (error) {
    // The same id a moment ago (a double Enter): the first one stands.
    if (error.code === "23505" && input.id) {
      const { data: stored } = await db
        .from("contact_activities")
        .select(DEAL_ENTRY_COLUMNS)
        .eq("id", input.id)
        .maybeSingle();
      if (stored) return { row: stored, repeated: true, spaceId: deal.user_id, title: deal.title };
    }
    throw entryErrorOf(error);
  }
  return { row: data, repeated: false, spaceId: deal.user_id, title: deal.title };
}

export type DealEntryPatch = {
  type?: Database["public"]["Enums"]["contact_activity_type"];
  content?: string;
  occurredAt?: string;
  files?: EntryFile[];
};

/** Changes an entry (its author or the owner; the database stamps "edited"). */
export async function updateDealEntry(
  db: Db,
  entryId: string,
  patch: DealEntryPatch,
  now: Date = new Date(),
): Promise<DealEntryRow> {
  if (patch.occurredAt && Date.parse(patch.occurredAt) > now.getTime() + 60_000) {
    throw new DealEntryError("future");
  }
  const values: Database["public"]["Tables"]["contact_activities"]["Update"] = {};
  if (patch.type) values.type = patch.type;
  if (patch.content !== undefined) values.content = patch.content.trim();
  if (patch.occurredAt) values.occurred_at = patch.occurredAt;
  if (patch.files) values.attachments = patch.files as unknown as NonNullable<Json>;
  const { data, error } = await db
    .from("contact_activities")
    .update(values)
    .eq("id", entryId)
    .not("deal_id", "is", null)
    .select(DEAL_ENTRY_COLUMNS)
    .maybeSingle();
  if (error) throw entryErrorOf(error);
  if (!data) throw new DealEntryError("forbidden");
  return data;
}

/** The row as it was, for the trash; the delete goes through the same policies. */
export async function deleteDealEntry(
  db: Db,
  entryId: string,
): Promise<Database["public"]["Tables"]["contact_activities"]["Row"]> {
  const { data: row, error: readError } = await db
    .from("contact_activities")
    .select("*")
    .eq("id", entryId)
    .not("deal_id", "is", null)
    .maybeSingle();
  if (readError && readError.code !== "22P02") throw readError;
  if (!row) throw new DealEntryError("notFound");
  const { data, error } = await db
    .from("contact_activities")
    .delete()
    .eq("id", entryId)
    .select("id");
  if (error) throw entryErrorOf(error);
  if (!data?.length) throw new DealEntryError("forbidden");
  return row;
}

/** What an entry holds, for analytics: counts only, never the text. */
export function entryShape(content: string, files: number) {
  return {
    mentions: Math.min(mentionsIn(content).length, 20),
    contacts: Math.min(contactsIn(content).length, 20),
    files: Math.min(files, 5),
  };
}
