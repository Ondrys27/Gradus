"use client";

import { useId, type ReactNode } from "react";
import { FileIcon, FilmIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { formatFileSize } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_FILES } from "./attachments";
import { filesFromTransfer, type AttachmentItem, type useAttachments } from "./use-attachments";

type Attachments = ReturnType<typeof useAttachments>;

/**
 * "Attach files": a real file input behind its label (the system picker; on
 * a phone the gallery and the camera), several at once, and the attached
 * files as previews with name, size, progress, the reason of a failure and a
 * cross. `extra` sits beside the button ("Capture this screen" in the app).
 * Dropping and pasting go through dropAndPaste() on the form.
 */
export function AttachmentPicker({
  attachments,
  disabled,
  extra,
}: {
  attachments: Attachments;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  const t = useTranslations("feedback.attachments");
  const inputId = useId();
  const full =
    attachments.items.filter((item) => item.status !== "error").length >= ATTACHMENT_MAX_FILES;
  const off = disabled || full;
  return (
    <div className="flex flex-col gap-2" data-testid="report-attachments">
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={inputId}
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 cursor-pointer gap-2 px-3 has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
            off && "pointer-events-none opacity-50",
          )}
        >
          <PaperclipIcon aria-hidden />
          {t("attach")}
          <input
            id={inputId}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            disabled={off}
            aria-describedby={`${inputId}-hint`}
            data-testid="report-file-input"
            className="sr-only"
            onChange={(event) => {
              attachments.add(Array.from(event.target.files ?? []));
              // The same file can be chosen again after removing it.
              event.target.value = "";
            }}
          />
        </label>
        {extra}
      </div>
      <p id={`${inputId}-hint`} className="text-xs text-pretty text-ink-muted">
        {t("hint", { max: ATTACHMENT_MAX_FILES })}
      </p>
      {attachments.items.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t("listLabel")}>
          {attachments.items.map((item) => (
            <AttachmentRow
              key={item.key}
              item={item}
              disabled={disabled}
              onRemove={() => attachments.remove(item.key)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function AttachmentRow({
  item,
  disabled,
  onRemove,
}: {
  item: AttachmentItem;
  disabled?: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations("feedback.attachments");
  const settings = useFormatSettings();
  const size = formatFileSize(item.size, settings);
  const failed = item.status === "error";
  return (
    <li
      data-testid="report-attachment"
      data-status={item.status}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-canvas-deep/40 p-2",
        failed ? "border-pink/40" : "border-line",
      )}
    >
      <Thumbnail item={item} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-sm text-ink" title={item.name}>
          {item.name}
        </p>
        {failed ? (
          <p role="alert" className="text-xs text-pink">
            {t(`errors.${item.error ?? "failed"}`, {
              max: item.maxBytes ? formatFileSize(item.maxBytes, settings) : "",
              count: ATTACHMENT_MAX_FILES,
            })}
          </p>
        ) : item.status === "uploading" ? (
          <div className="flex items-center gap-2">
            <ProgressBar
              value={Math.round(item.progress * 100)}
              size="sm"
              className="flex-1"
              label={t("uploading", { name: item.name })}
            />
            <span className="text-xs text-ink-muted tabular-nums">{size}</span>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            {size} · {t("ready")}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={t("remove", { name: item.name })}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-muted outline-none hover:bg-ink/5 hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 disabled:pointer-events-none disabled:opacity-50"
      >
        <XIcon aria-hidden className="size-4" />
      </button>
    </li>
  );
}

function Thumbnail({ item }: { item: AttachmentItem }) {
  const box = "size-12 shrink-0 overflow-hidden rounded-lg border border-line bg-canvas";
  // HEIC shows only in Safari: elsewhere the file icon stands in.
  if (
    item.preview &&
    item.kind === "image" &&
    item.mime !== "image/heic" &&
    item.mime !== "image/heif"
  ) {
    return (
      // An object URL of the person's own file: next/image has nothing to optimise.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={item.preview} alt="" className={cn(box, "object-cover")} />
    );
  }
  if (item.preview && item.kind === "video") {
    return (
      <video
        src={item.preview}
        muted
        playsInline
        preload="metadata"
        className={cn(box, "object-cover")}
      />
    );
  }
  const Icon = item.kind === "video" ? FilmIcon : FileIcon;
  return (
    <span className={cn(box, "grid place-items-center text-ink-muted")}>
      <Icon aria-hidden className="size-5" />
    </span>
  );
}

/**
 * Props for the form: files dropped anywhere on it or pasted into it (⌘V /
 * Ctrl+V; a screenshot is often only in the clipboard) are attached. A paste
 * without files stays an ordinary text paste.
 */
export function dropAndPaste(attachments: Attachments, disabled?: boolean) {
  return {
    onDragOver: (event: React.DragEvent) => {
      if (disabled || !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    },
    onDrop: (event: React.DragEvent) => {
      const files = filesFromTransfer(event.dataTransfer);
      if (disabled || files.length === 0) return;
      event.preventDefault();
      attachments.add(files);
    },
    onPaste: (event: React.ClipboardEvent) => {
      const files = filesFromTransfer(event.clipboardData);
      if (disabled || files.length === 0) return;
      event.preventDefault();
      attachments.add(files);
    },
  };
}
