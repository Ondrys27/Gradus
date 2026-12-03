"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { warmDynamic } from "@/lib/warm-dynamic";

export function EditorSkeleton() {
  return (
    <div className="flex flex-col gap-3 pt-16" aria-hidden>
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  );
}

/**
 * The editor (Tiptap) loads only once a note is open, so the list is never
 * kept waiting. Pointing at Notes or a note fetches it ahead
 * (`NoteEditor.preload()`, the warmers of 35.1); then it opens without a
 * skeleton.
 */
export const NoteEditor = warmDynamic(
  () => import("./note-editor").then((module) => module.NoteEditor),
  { loading: EditorSkeleton },
);
