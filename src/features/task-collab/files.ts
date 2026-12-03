import { chatFileType } from "@/features/chat/types";
import { TASK_FILE_MAX_BYTES, type TaskKind } from "./types";

/**
 * Files of a task (34.2): what the bucket task-files takes (its allowed
 * types in the migration), and where a file goes:
 * <space>/<kind>/<task>/<id>/<name>. Pure, for the screens, Grady's tools
 * and the tests.
 */

const EXTRA_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  heic: "image/heic",
  heif: "image/heif",
};
const EXTRA_MIMES = new Set(Object.values(EXTRA_TYPES));

/** The type a file is stored as, or null when a task does not take it. */
export function taskFileType(file: { name: string; type: string }): string | null {
  const chat = chatFileType(file);
  if (chat) return chat;
  const reported = file.type.toLowerCase();
  if (EXTRA_MIMES.has(reported)) return reported;
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!reported || reported === "application/octet-stream" || reported.startsWith("video/")) {
    return EXTRA_TYPES[extension] ?? null;
  }
  return null;
}

/** The file picker's filter. */
export const TASK_FILE_ACCEPT = [
  "image/*",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
  "application/pdf",
  ".doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip,.txt,.csv,.mp4,.mov,.webm,.mp3,.m4a,.heic",
].join(",");

export type FileProblem = "type" | "size";

export function taskFileProblem(file: {
  name: string;
  type: string;
  size: number;
}): FileProblem | null {
  if (!taskFileType(file)) return "type";
  if (file.size > TASK_FILE_MAX_BYTES || file.size < 0) return "size";
  return null;
}

/** A name safe in a storage path: no slashes, no control characters, at most 120 characters. */
export function cleanFileName(name: string): string {
  const base = name
    .normalize("NFC")
    .replace(/[\\/\u0000-\u001f\u007f]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .trim()
    .slice(-120);
  return base.replace(/^\.+/, "") || "file";
}

export function taskFilePath(
  space: string,
  kind: TaskKind,
  task: string,
  fileId: string,
  name: string,
): string {
  return `${space}/${kind}/${task}/${fileId}/${cleanFileName(name)}`;
}

/** Whether a file is shown as a picture or a document preview. */
export function previewKind(mime: string): "image" | "pdf" | "video" | null {
  if (/^image\/(jpeg|png|webp|gif)$/.test(mime)) return "image";
  if (mime === "application/pdf") return "pdf";
  if (/^video\/(mp4|webm|quicktime)$/.test(mime)) return "video";
  return null;
}
