import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_SNIFF_BYTES,
  ATTACHMENT_TYPES,
  ATTACHMENT_UPLOADS_PER_HOUR_ANONYMOUS,
  ATTACHMENT_UPLOADS_PER_HOUR_USER,
  checkAttachment,
  cleanAttachmentName,
  type StoredAttachment,
} from "../attachments";
import { judgeUpload, sizeFromHeaders, type UploadRow } from "./attachment-judge";

type Admin = ReturnType<typeof createAdminClient>;

/** Who is attaching: a signed-in account, or an anonymous visitor of the support page by address fingerprint. */
export type AttachmentSender = { userId: string } | { userId: null; ipHash: string };

function ipHashOf(sender: AttachmentSender): string | null {
  return "ipHash" in sender ? sender.ipHash : null;
}

export type SlotResult =
  | { ok: true; id: string; url: string }
  | { ok: false; error: "invalid" | "limited" | "failed"; problem?: string; maxBytes?: number };

/**
 * One upload link: the file is checked by its declared type and size, the
 * link is recorded under the sender (hourly limit), and the browser then puts
 * the file straight into the private bucket. Nothing is trusted yet: the
 * report checks the stored bytes when it claims the file.
 */
export async function issueUploadSlot(
  admin: Admin,
  sender: AttachmentSender,
  file: { name: string; type: string; size: number },
): Promise<SlotResult> {
  const check = checkAttachment(file);
  if (!check.ok)
    return { ok: false, error: "invalid", problem: check.problem, maxBytes: check.maxBytes };
  const folder = sender.userId ? `${sender.userId}/uploads` : "anon";
  const path = `${folder}/${crypto.randomUUID()}.${ATTACHMENT_TYPES[check.mime].ext}`;
  const { data: id, error } = await admin.rpc("bug_report_upload_slot", {
    // Null for an anonymous sender; the generated type does not know SQL null.
    _user_id: sender.userId as string,
    _ip_hash: ipHashOf(sender) as string,
    _path: path,
    _name: cleanAttachmentName(file.name),
    _mime: check.mime,
    _size: file.size,
    _limit: sender.userId
      ? ATTACHMENT_UPLOADS_PER_HOUR_USER
      : ATTACHMENT_UPLOADS_PER_HOUR_ANONYMOUS,
  });
  if (error) {
    console.error("[report attachments] slot failed", error.code ?? error.message);
    return { ok: false, error: "failed" };
  }
  if (!id) return { ok: false, error: "limited" };
  const signed = await admin.storage.from(ATTACHMENT_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    console.error("[report attachments] upload link failed", signed.error?.message);
    await admin
      .from("bug_report_uploads")
      .delete()
      .eq("id", id as string);
    return { ok: false, error: "failed" };
  }
  return { ok: true, id: id as string, url: signed.data.signedUrl };
}

/**
 * The first bytes and the full size of a stored file, from one Range request
 * through a one-minute link (the size from Content-Range, or Content-Length
 * when the storage sends the whole file; then only the first bytes are read).
 */
async function probe(
  admin: Admin,
  path: string,
): Promise<{ size: number | null; head: Uint8Array | null }> {
  const { data } = await admin.storage.from(ATTACHMENT_BUCKET).createSignedUrl(path, 60);
  if (!data?.signedUrl) return { size: null, head: null };
  try {
    const response = await fetch(data.signedUrl, {
      headers: { Range: `bytes=0-${ATTACHMENT_SNIFF_BYTES - 1}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || !response.body) return { size: null, head: null };
    return {
      size: sizeFromHeaders(response.headers, response.status),
      head: await firstBytes(response.body),
    };
  } catch {
    return { size: null, head: null };
  }
}

async function firstBytes(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (length < ATTACHMENT_SNIFF_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    length += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const head = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    head.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return head.subarray(0, ATTACHMENT_SNIFF_BYTES);
}

/**
 * Ties the sender's uploads to a stored report: each one must be the
 * sender's own, unclaimed and fresh, and the stored file must be its declared
 * type (by its bytes) within its size limit. What fails is removed from the
 * bucket. The report keeps the rest in bug_reports.attachments. Never throws:
 * the report matters more than its files.
 */
export async function claimAttachments(
  admin: Admin,
  sender: AttachmentSender,
  reportId: string,
  ids: readonly string[],
): Promise<{ kept: StoredAttachment[]; rejected: number }> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { kept: [], rejected: 0 };
  try {
    let query = admin
      .from("bug_report_uploads")
      .select("id, path, user_id, ip_hash, name, mime, size, report_id, created_at")
      .in("id", unique);
    query = sender.userId
      ? query.eq("user_id", sender.userId)
      : query.is("user_id", null).eq("ip_hash", ipHashOf(sender) ?? "");
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as UploadRow[];
    const kept: StoredAttachment[] = [];
    const removed: string[] = [];
    // In the order the person attached them.
    for (const id of unique) {
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) continue;
      const verdict = judgeUpload(row, await probe(admin, row.path), new Date());
      if (verdict.ok) kept.push(verdict.attachment);
      else if (verdict.remove) removed.push(row.path);
    }
    if (removed.length > 0) {
      await admin.storage.from(ATTACHMENT_BUCKET).remove(removed);
      await admin.from("bug_report_uploads").delete().in("path", removed);
    }
    if (kept.length > 0) {
      const claimed = await admin
        .from("bug_report_uploads")
        .update({ report_id: reportId })
        .in(
          "path",
          kept.map((file) => file.path),
        )
        .is("report_id", null);
      if (claimed.error) throw claimed.error;
      const stored = await admin
        .from("bug_reports")
        .update({ attachments: kept })
        .eq("id", reportId);
      if (stored.error) throw stored.error;
    }
    return { kept, rejected: unique.length - kept.length };
  } catch (error) {
    console.error(
      "[report attachments] claim failed",
      (error as { code?: string })?.code ?? "unknown",
    );
    return { kept: [], rejected: unique.length };
  }
}

/** A report's attachments for the administration: a short signed link to each. */
export async function attachmentLinks(
  admin: Admin,
  files: readonly StoredAttachment[],
  seconds: number,
): Promise<(StoredAttachment & { url: string | null })[]> {
  if (files.length === 0) return [];
  const { data } = await admin.storage.from(ATTACHMENT_BUCKET).createSignedUrls(
    files.map((file) => file.path),
    seconds,
  );
  return files.map((file) => ({
    ...file,
    url: data?.find((link) => link.path === file.path)?.signedUrl ?? null,
  }));
}

/** The daily cleanup: uploads nobody attached within a day leave the bucket. */
export async function purgeStaleUploads(admin: Admin): Promise<number> {
  const { data, error } = await admin.rpc("purge_bug_report_uploads", { _limit: 500 });
  if (error) throw new Error(`purge_bug_report_uploads: ${error.message}`);
  const paths = ((data ?? []) as { path: string }[]).map((row) => row.path);
  if (paths.length > 0) {
    const removed = await admin.storage.from(ATTACHMENT_BUCKET).remove(paths);
    if (removed.error) throw new Error(`bug-attachments remove: ${removed.error.message}`);
  }
  return paths.length;
}
