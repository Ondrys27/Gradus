"use server";

import { z } from "zod";
import { SNIFF_BYTES, contentMatchesType } from "@/features/chat/server/file-check";
import { measure } from "@/lib/analytics/instrument";
import { track } from "@/lib/analytics/track";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import {
  ENTRY_FILES_BUCKET,
  ENTRY_FILES_MAX,
  ENTRY_FILE_MAX_BYTES,
  ENTRY_MAX,
  entryFiles,
  isDealFilePath,
  type EntryFile,
} from "./entries";
import {
  DealEntryError,
  addDealEntry,
  deleteDealEntry,
  entryShape,
  readEntryDeal,
  updateDealEntry,
  type DealEntryRow,
} from "./ops";

/**
 * A deal's history from the screens (33.1): write, change and delete an entry.
 * The user is the session's, the space the deal's; every write goes through
 * the person's own client (row policies, the database guard). Files were
 * uploaded by the browser into the deal's folder; here their size and first
 * bytes are checked before the entry names them (what fails is removed).
 * Deleting keeps the entry in the trash. Failures come back as codes.
 */

export type DealEntryActionError =
  DealEntryError["code"] | "fileMissing" | "fileType" | "fileTooLarge" | "unknown";

export type DealEntryResult<T> = { ok: true; data: T } | { ok: false; error: DealEntryActionError };

const uuid = z.uuid();
const fileSchema = z.object({
  path: z.string().min(1).max(400),
  name: z.string().trim().min(1).max(200),
  type: z.string().min(1).max(120),
});
const typeSchema = z.enum(["note", "call", "meeting", "email", "sms", "other"]);
const momentSchema = z.iso.datetime({ offset: true });

const createSchema = z.object({
  id: uuid,
  dealId: uuid,
  type: typeSchema,
  content: z.string().max(ENTRY_MAX),
  occurredAt: momentSchema.nullable(),
  contactId: uuid.nullable(),
  files: z.array(fileSchema).max(ENTRY_FILES_MAX),
  from: z.enum(["detail", "card", "contact", "quick", "search", "bubble"]),
});
export type CreateDealEntryInput = z.infer<typeof createSchema>;

const editSchema = z.object({
  id: uuid,
  type: typeSchema.optional(),
  content: z.string().max(ENTRY_MAX).optional(),
  occurredAt: momentSchema.optional(),
  files: z.array(fileSchema).max(ENTRY_FILES_MAX).optional(),
});
export type EditDealEntryInput = z.infer<typeof editSchema>;

type Session = { db: Awaited<ReturnType<typeof createClient>>; userId: string };

async function session(): Promise<Session | null> {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  return typeof userId === "string" && userId ? { db, userId } : null;
}

class FileProblem extends Error {
  constructor(readonly code: "fileMissing" | "fileType" | "fileTooLarge") {
    super(code);
  }
}

function run<T>(name: string, work: (s: Session) => Promise<T>): Promise<DealEntryResult<T>> {
  return measure(`dealHistory.${name}`, async (): Promise<DealEntryResult<T>> => {
    try {
      const current = await session();
      if (!current) return { ok: false, error: "forbidden" };
      return { ok: true, data: await work(current) };
    } catch (error) {
      if (error instanceof DealEntryError || error instanceof FileProblem) {
        return { ok: false, error: error.code };
      }
      console.error(`deal history ${name} failed`, error);
      return { ok: false, error: "unknown" };
    }
  })();
}

/**
 * Checks the uploaded files of a deal: in its folder, there, not larger than
 * allowed and of the type their bytes say. A file that fails is removed.
 */
async function checkFiles(
  { db }: Session,
  space: string,
  dealId: string,
  files: z.infer<typeof fileSchema>[],
): Promise<EntryFile[]> {
  const bucket = db.storage.from(ENTRY_FILES_BUCKET);
  const out: EntryFile[] = [];
  for (const file of files) {
    if (!isDealFilePath(file.path, space, dealId)) throw new FileProblem("fileMissing");
    const folder = file.path.slice(0, file.path.lastIndexOf("/"));
    const name = file.path.slice(file.path.lastIndexOf("/") + 1);
    const { data: listed } = await bucket.list(folder, { search: name, limit: 5 });
    const entry = listed?.find((item) => item.name === name);
    if (!entry) throw new FileProblem("fileMissing");
    const size = Number((entry.metadata as { size?: number } | null)?.size ?? 0);
    if (size < 1 || size > ENTRY_FILE_MAX_BYTES) {
      await bucket.remove([file.path]);
      throw new FileProblem("fileTooLarge");
    }
    const signed = await bucket.createSignedUrl(file.path, 30);
    if (!signed.data) throw new FileProblem("fileMissing");
    const response = await fetch(signed.data.signedUrl, {
      headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new FileProblem("fileMissing");
    const head = new Uint8Array(await response.arrayBuffer()).slice(0, SNIFF_BYTES);
    if (!contentMatchesType(file.type, head)) {
      await bucket.remove([file.path]);
      throw new FileProblem("fileType");
    }
    out.push({ path: file.path, name: file.name, size, type: file.type });
  }
  return out;
}

export async function createDealEntryAction(
  input: CreateDealEntryInput,
): Promise<DealEntryResult<DealEntryRow>> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const value = parsed.data;
  return run("create", async (current) => {
    const deal = await readEntryDeal(current.db, value.dealId);
    if (!deal) throw new DealEntryError("notFound");
    const files = await checkFiles(current, deal.user_id, deal.id, value.files);
    const now = new Date();
    const result = await addDealEntry(
      current.db,
      {
        id: value.id,
        dealId: deal.id,
        type: value.type,
        content: value.content,
        occurredAt: value.occurredAt,
        contactId: value.contactId,
        files,
      },
      now,
    );
    if (!result.repeated) {
      await track(
        "deal_entry_created",
        {
          from: value.from,
          type: value.type,
          backdated:
            value.occurredAt !== null && now.getTime() - Date.parse(value.occurredAt) > 5 * 60_000,
          ...entryShape(value.content, files.length),
        },
        { userId: current.userId },
      );
    }
    return result.row;
  });
}

export async function editDealEntryAction(
  input: EditDealEntryInput,
): Promise<DealEntryResult<DealEntryRow>> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const value = parsed.data;
  return run("edit", async (current) => {
    const { data: before, error } = await current.db
      .from("contact_activities")
      .select("id, user_id, deal_id, actor_id, attachments")
      .eq("id", value.id)
      .not("deal_id", "is", null)
      .maybeSingle();
    if (error && error.code !== "22P02") throw error;
    if (!before?.deal_id) throw new DealEntryError("notFound");
    let files: EntryFile[] | undefined;
    if (value.files) {
      const kept = new Map(entryFiles(before.attachments).map((file) => [file.path, file]));
      const added = value.files.filter((file) => !kept.has(file.path));
      const checked = await checkFiles(current, before.user_id, before.deal_id, added);
      files = value.files.map(
        (file) => kept.get(file.path) ?? checked.find((item) => item.path === file.path)!,
      );
    }
    const row = await updateDealEntry(current.db, value.id, {
      type: value.type,
      content: value.content,
      occurredAt: value.occurredAt,
      files,
    });
    await track(
      "deal_entry_updated",
      {
        type: row.type,
        own: before.actor_id === current.userId,
        files: entryFiles(row.attachments).length,
      },
      { userId: current.userId },
    );
    return row;
  });
}

/** Deletes an entry into the trash (restorable in Settings → Trash for its days). */
export async function deleteDealEntryAction(entryId: string): Promise<DealEntryResult<null>> {
  if (!uuid.safeParse(entryId).success) return { ok: false, error: "invalid" };
  return run("delete", async (current) => {
    const row = await deleteDealEntry(current.db, entryId);
    // The row as a client may write it again (Restore): the database stamps the rest.
    const kept: Record<string, Json> = {
      user_id: row.user_id,
      contact_id: row.contact_id,
      deal_id: row.deal_id,
      type: row.type,
      content: row.content,
      occurred_at: row.occurred_at,
      attachments: row.attachments,
    };
    const title = (row.content ?? "").split("\n")[0]!.trim().slice(0, 200) || null;
    const { error } = await createAdminClient()
      .from("trash_items")
      .insert({
        user_id: current.userId,
        space_id: row.user_id,
        kind: "deal_entry",
        record_id: row.id,
        title,
        via: "app",
        records: [
          {
            table: "contact_activities",
            match: { id: row.id },
            op: "delete",
            row: kept,
          },
        ] as unknown as Json,
      });
    if (error) console.error("deal history: keeping a deletion failed", error.message);
    await track(
      "deal_entry_deleted",
      { own: row.actor_id === current.userId },
      { userId: current.userId },
    );
    return null;
  });
}
