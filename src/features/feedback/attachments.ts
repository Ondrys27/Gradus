import { z } from "zod";

/**
 * Files attached to a report ("Report a problem" and the support page): what
 * may be attached, how big, and what a file really is by its first bytes.
 * Pure, so the browser, the server and the tests share one set of rules.
 */

const MB = 1024 * 1024;

export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_IMAGE_MAX_BYTES = 10 * MB;
export const ATTACHMENT_VIDEO_MAX_BYTES = 25 * MB;
/** Upload links per hour: a signed-in account, an anonymous address on the support page. */
export const ATTACHMENT_UPLOADS_PER_HOUR_USER = 30;
export const ATTACHMENT_UPLOADS_PER_HOUR_ANONYMOUS = 10;
/** The private bucket (only the administration reads, through short signed links). */
export const ATTACHMENT_BUCKET = "bug-attachments";
/** How long the administration's links to an attachment work. */
export const ATTACHMENT_LINK_SECONDS = 300;
export const ATTACHMENT_UPLOAD_ENDPOINT = "/api/report-attachments";

export const ATTACHMENT_TYPES = {
  "image/png": { ext: "png", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "image/jpeg": { ext: "jpg", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "image/webp": { ext: "webp", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "image/heic": { ext: "heic", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "image/heif": { ext: "heif", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "image/gif": { ext: "gif", kind: "image", maxBytes: ATTACHMENT_IMAGE_MAX_BYTES },
  "video/mp4": { ext: "mp4", kind: "video", maxBytes: ATTACHMENT_VIDEO_MAX_BYTES },
  "video/quicktime": { ext: "mov", kind: "video", maxBytes: ATTACHMENT_VIDEO_MAX_BYTES },
} as const;

export type AttachmentMime = keyof typeof ATTACHMENT_TYPES;
export const ATTACHMENT_MIMES = Object.keys(ATTACHMENT_TYPES) as AttachmentMime[];

/** For the file input: the types and the extensions (a HEIC from Windows often has no type). */
export const ATTACHMENT_ACCEPT = [
  ...ATTACHMENT_MIMES,
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".heic",
  ".heif",
  ".gif",
  ".mp4",
  ".mov",
].join(",");

const BY_EXTENSION: Record<string, AttachmentMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  qt: "video/quicktime",
};

const ALIASES: Record<string, AttachmentMime> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
  "image/heic-sequence": "image/heic",
  "image/heif-sequence": "image/heif",
  "video/x-m4v": "video/mp4",
};

export function isAttachmentMime(value: string): value is AttachmentMime {
  return Object.hasOwn(ATTACHMENT_TYPES, value);
}

/** The file's type from what the browser says, else from the extension; null = not allowed. */
export function attachmentMime(file: { name: string; type: string }): AttachmentMime | null {
  const declared = file.type.trim().toLowerCase();
  if (isAttachmentMime(declared)) return declared;
  if (ALIASES[declared]) return ALIASES[declared];
  // An empty or generic type: the extension decides (the bytes are checked on the server).
  if (declared === "" || declared === "application/octet-stream") {
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    return file.name.includes(".") ? (BY_EXTENSION[ext] ?? null) : null;
  }
  return null;
}

export type AttachmentProblem = "type" | "tooLarge" | "empty" | "tooMany";

export type AttachmentCheck =
  { ok: true; mime: AttachmentMime } | { ok: false; problem: AttachmentProblem; maxBytes?: number };

/** Whether one file may be attached: an allowed type within its size limit. */
export function checkAttachment(file: {
  name: string;
  type: string;
  size: number;
}): AttachmentCheck {
  const mime = attachmentMime(file);
  if (!mime) return { ok: false, problem: "type" };
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, problem: "empty" };
  const { maxBytes } = ATTACHMENT_TYPES[mime];
  if (file.size > maxBytes) return { ok: false, problem: "tooLarge", maxBytes };
  return { ok: true, mime };
}

/**
 * Of the files being added, which fit: the first ones up to the count limit
 * (the files already attached count), each one checked on its own.
 */
export function triageAttachments<T extends { name: string; type: string; size: number }>(
  files: readonly T[],
  alreadyAttached: number,
): { file: T; check: AttachmentCheck }[] {
  let room = Math.max(0, ATTACHMENT_MAX_FILES - alreadyAttached);
  return files.map((file) => {
    if (room === 0) return { file, check: { ok: false, problem: "tooMany" } };
    const check = checkAttachment(file);
    if (check.ok) room -= 1;
    return { file, check };
  });
}

/** A safe file name for the administration: no folders, no control characters, 200 characters. */
export function cleanAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (clean || "file").slice(0, 200);
}

// -----------------------------------------------------------------------------
// What the bytes say
// -----------------------------------------------------------------------------

/** How many bytes from the start are enough to tell. */
export const ATTACHMENT_SNIFF_BYTES = 64;

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, to));
}

/** HEIF still images (HEIC from an iPhone included), by the brand of the ftyp box. */
const HEIF_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);
/** The first atoms a QuickTime file without an ftyp box can start with. */
const QUICKTIME_ATOMS = new Set(["moov", "mdat", "wide", "free", "skip", "pnot"]);

export type SniffedAttachment = "png" | "jpeg" | "gif" | "webp" | "heif" | "mp4" | "quicktime";

export function sniffAttachment(bytes: Uint8Array): SniffedAttachment | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "webp";
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (HEIF_BRANDS.has(brand)) return "heif";
    if (brand === "qt  ") return "quicktime";
    return "mp4";
  }
  if (bytes.length >= 8 && QUICKTIME_ATOMS.has(ascii(bytes, 4, 8))) return "quicktime";
  return null;
}

const EXPECTED: Record<AttachmentMime, SniffedAttachment[]> = {
  "image/png": ["png"],
  "image/jpeg": ["jpeg"],
  "image/webp": ["webp"],
  "image/heic": ["heif"],
  "image/heif": ["heif"],
  "image/gif": ["gif"],
  // A phone's MP4 and MOV are both ISO media files; what matters is that it is a video.
  "video/mp4": ["mp4", "quicktime"],
  "video/quicktime": ["quicktime", "mp4"],
};

/** Whether the file's first bytes are what its type says. */
export function attachmentContentMatches(mime: AttachmentMime, bytes: Uint8Array): boolean {
  const sniffed = sniffAttachment(bytes);
  return sniffed !== null && EXPECTED[mime].includes(sniffed);
}

// -----------------------------------------------------------------------------
// The wire
// -----------------------------------------------------------------------------

/** Asking for an upload link: the file as the browser sees it. */
export const uploadRequestSchema = z.strictObject({
  name: z.string().min(1).max(500),
  type: z.string().max(200),
  size: z.number().int().positive(),
});

/** The upload ids a report claims, sent with the report. */
export const attachmentIdsSchema = z.array(z.uuid()).max(ATTACHMENT_MAX_FILES);

/** One kept attachment, as bug_reports.attachments holds it. */
export const storedAttachmentSchema = z.object({
  path: z.string().min(1).max(300),
  name: z.string().min(1).max(200),
  mime: z.enum(ATTACHMENT_MIMES as [AttachmentMime, ...AttachmentMime[]]),
  size: z.number().int().positive(),
});

export type StoredAttachment = z.infer<typeof storedAttachmentSchema>;

/** The attachments column read back, anything malformed left out. */
export function readStoredAttachments(value: unknown): StoredAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = storedAttachmentSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}
