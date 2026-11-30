import {
  ATTACHMENT_TYPES,
  attachmentContentMatches,
  isAttachmentMime,
  type StoredAttachment,
} from "../attachments";

/** A row of bug_report_uploads as the claim reads it. */
export type UploadRow = {
  id: string;
  path: string;
  user_id: string | null;
  ip_hash: string | null;
  name: string;
  mime: string;
  size: number;
  report_id: string | null;
  created_at: string;
};

/** An upload link works two hours; a report claims only files uploaded within that. */
export const UPLOAD_CLAIM_HOURS = 2;

export type UploadVerdict =
  | { ok: true; attachment: StoredAttachment }
  /** `remove` = the stored file goes (not what it claimed to be); false = leave it alone. */
  | {
      ok: false;
      reason: "claimed" | "stale" | "missing" | "tooLarge" | "content";
      remove: boolean;
    };

/**
 * Whether a report keeps one upload: the sender's own row (the query already
 * filters by sender), not claimed yet, fresh, present in the bucket, within
 * its type's size limit and with the bytes of its type. Pure.
 */
export function judgeUpload(
  row: UploadRow,
  stored: { size: number | null; head: Uint8Array | null },
  now: Date,
): UploadVerdict {
  if (row.report_id) return { ok: false, reason: "claimed", remove: false };
  const age = now.getTime() - new Date(row.created_at).getTime();
  if (!(age <= UPLOAD_CLAIM_HOURS * 3_600_000))
    return { ok: false, reason: "stale", remove: false };
  if (!isAttachmentMime(row.mime)) return { ok: false, reason: "content", remove: true };
  if (stored.size === null || !stored.head) return { ok: false, reason: "missing", remove: false };
  if (stored.size <= 0 || stored.size > ATTACHMENT_TYPES[row.mime].maxBytes) {
    return { ok: false, reason: "tooLarge", remove: true };
  }
  if (!attachmentContentMatches(row.mime, stored.head)) {
    return { ok: false, reason: "content", remove: true };
  }
  return {
    ok: true,
    attachment: { path: row.path, name: row.name, mime: row.mime, size: stored.size },
  };
}

/**
 * A stored file's full size from the answer to a Range request: the total of
 * Content-Range ("bytes 0-63/48213"), or Content-Length of a whole answer.
 */
export function sizeFromHeaders(headers: Headers, status: number): number | null {
  const total = /\/(\d+)\s*$/.exec(headers.get("content-range") ?? "")?.[1];
  if (status === 206) return total ? Number(total) : null;
  const length = headers.get("content-length");
  return length && /^\d+$/.test(length) ? Number(length) : null;
}
