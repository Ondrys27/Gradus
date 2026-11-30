"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ATTACHMENT_TYPES,
  ATTACHMENT_UPLOAD_ENDPOINT,
  triageAttachments,
  type AttachmentMime,
  type AttachmentProblem,
} from "./attachments";

/** Why a file did not make it: a rule (type, size, count), the hourly limit, or the upload. */
export type AttachmentError = AttachmentProblem | "limited" | "failed";

export type AttachmentItem = {
  key: string;
  name: string;
  size: number;
  mime: AttachmentMime | null;
  kind: "image" | "video" | null;
  /** An object URL for the preview of an image or a video, while the dialog is open. */
  preview: string | null;
  status: "uploading" | "done" | "error";
  /** 0–1 while uploading. */
  progress: number;
  error: AttachmentError | null;
  /** The size limit the file broke, for "larger than 10 MB". */
  maxBytes: number | null;
  /** The upload's id, sent with the report. */
  uploadId: string | null;
};

class UploadError extends Error {
  constructor(
    readonly reason: AttachmentError,
    readonly maxBytes: number | null = null,
  ) {
    super(reason);
  }
}

async function requestSlot(file: File, mime: AttachmentMime): Promise<{ id: string; url: string }> {
  let response: Response;
  try {
    response = await fetch(ATTACHMENT_UPLOAD_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ name: file.name || "file", type: mime, size: file.size }),
    });
  } catch {
    throw new UploadError("failed");
  }
  const body = (await response.json().catch(() => null)) as {
    id?: string;
    url?: string;
    problem?: AttachmentProblem;
    maxBytes?: number;
  } | null;
  if (response.status === 429) throw new UploadError("limited");
  if (response.status === 400 && body?.problem)
    throw new UploadError(body.problem, body.maxBytes ?? null);
  if (!response.ok || !body?.id || !body.url) throw new UploadError("failed");
  return { id: body.id, url: body.url };
}

/** The file straight into the private bucket through the signed link, with progress. */
function putFile(
  url: string,
  file: File,
  mime: AttachmentMime,
  onProgress: (share: number) => void,
  register: (abort: () => void) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", mime);
    request.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (key) request.setRequestHeader("apikey", key);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300 ? resolve() : reject(new UploadError("failed"));
    request.onerror = () => reject(new UploadError("failed"));
    request.onabort = () => reject(new UploadError("failed"));
    register(() => request.abort());
    request.send(file);
  });
}

/**
 * The files of one report form: each one is checked when added (type, size,
 * at most five), uploaded at once with its progress, and can be removed. The
 * form sends the ids of the uploaded ones; it waits while any is uploading.
 */
export function useAttachments() {
  const [items, setItems] = useState<AttachmentItem[]>([]);
  // The list itself lives in a ref, so two quick additions count each other
  // and no upload starts inside a state updater (which may run twice).
  const list = useRef<AttachmentItem[]>([]);
  const aborts = useRef(new Map<string, () => void>());
  const count = useRef(0);

  const commit = useCallback((next: AttachmentItem[]) => {
    list.current = next;
    setItems(next);
  }, []);

  // Object URLs and running uploads end with the form.
  useEffect(() => {
    const running = aborts.current;
    const current = list;
    return () => {
      for (const item of current.current) if (item.preview) URL.revokeObjectURL(item.preview);
      for (const abort of running.values()) abort();
    };
  }, []);

  const patch = useCallback(
    (key: string, change: Partial<AttachmentItem>) => {
      if (!list.current.some((item) => item.key === key)) return;
      commit(list.current.map((item) => (item.key === key ? { ...item, ...change } : item)));
    },
    [commit],
  );

  const upload = useCallback(
    async (key: string, file: File, mime: AttachmentMime) => {
      try {
        const slot = await requestSlot(file, mime);
        if (!list.current.some((item) => item.key === key)) return;
        await putFile(
          slot.url,
          file,
          mime,
          (share) => patch(key, { progress: share }),
          (abort) => aborts.current.set(key, abort),
        );
        patch(key, { status: "done", progress: 1, uploadId: slot.id });
      } catch (error) {
        const reason = error instanceof UploadError ? error.reason : "failed";
        const maxBytes = error instanceof UploadError ? error.maxBytes : null;
        patch(key, { status: "error", error: reason, maxBytes });
      } finally {
        aborts.current.delete(key);
      }
    },
    [patch],
  );

  const add = useCallback(
    (files: readonly File[]) => {
      if (files.length === 0) return;
      const attached = list.current.filter((item) => item.status !== "error").length;
      const started: [string, File, AttachmentMime][] = [];
      const added = triageAttachments(files, attached).map(({ file, check }): AttachmentItem => {
        count.current += 1;
        const key = `file-${count.current}`;
        if (check.ok) started.push([key, file, check.mime]);
        return {
          key,
          name: file.name || "file",
          size: file.size,
          mime: check.ok ? check.mime : null,
          kind: check.ok ? ATTACHMENT_TYPES[check.mime].kind : null,
          preview:
            check.ok && typeof URL.createObjectURL === "function"
              ? URL.createObjectURL(file)
              : null,
          status: check.ok ? "uploading" : "error",
          progress: 0,
          error: check.ok ? null : check.problem,
          maxBytes: check.ok ? null : (check.maxBytes ?? null),
          uploadId: null,
        };
      });
      commit([...list.current, ...added]);
      for (const [key, file, mime] of started) void upload(key, file, mime);
    },
    [commit, upload],
  );

  const remove = useCallback(
    (key: string) => {
      aborts.current.get(key)?.();
      aborts.current.delete(key);
      const gone = list.current.find((item) => item.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      commit(list.current.filter((item) => item.key !== key));
    },
    [commit],
  );

  return {
    items,
    add,
    remove,
    uploading: items.some((item) => item.status === "uploading"),
    uploadIds: items.flatMap((item) =>
      item.status === "done" && item.uploadId ? [item.uploadId] : [],
    ),
  };
}

/**
 * Files dropped on the form or pasted into it (a screenshot is often only in
 * the clipboard). A paste without files stays an ordinary text paste.
 */
export function filesFromTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files = Array.from(data.files ?? []);
  if (files.length > 0) return files;
  return Array.from(data.items ?? [])
    .filter((item) => item.kind === "file")
    .flatMap((item) => {
      const file = item.getAsFile();
      return file ? [file] : [];
    });
}
