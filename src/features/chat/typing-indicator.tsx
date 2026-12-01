"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { usePeople } from "./people";
import { typingLabel } from "./typing";
import { useTyping } from "./typing-provider";
import type { ChatKind } from "./types";

/**
 * The words for who types in a conversation: "Honza píše…", "Honza a Iveta
 * píšou…"; in the list of a direct conversation only "píše…". Only people of
 * the space are named (a token nobody knows is left out).
 */
export function useTypingText(channelId: string | null, kind: ChatKind, short = false): string | null {
  const t = useTranslations("messages.typing");
  const { typists } = useTyping();
  const { byMember, nameOf } = usePeople();
  const names = typists(channelId)
    .filter((member) => byMember.has(member))
    .map((member) => nameOf(member));
  if (names.length === 0) return null;
  if (short && kind === "direct") return t("alone");
  const label = typingLabel(names);
  if (!label) return null;
  if (label.key === "one") return t("one", { name: label.name });
  if (label.key === "two") return t("two", { a: label.a, b: label.b });
  return t("many", { a: label.a, b: label.b, count: label.count });
}

/** Three dots that bounce one after another (still with reduced motion). */
export function TypingDots({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex items-end gap-0.5", className)}>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 rounded-full bg-current motion-safe:animate-bounce"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

/** A small bubble over the bottom of the messages, right above the composer, while someone types. */
export function TypingLine({ channelId, kind }: { channelId: string | null; kind: ChatKind }) {
  const text = useTypingText(channelId, kind);
  return (
    <div aria-live="polite" className="relative h-0 shrink-0">
      {text && (
        <p
          data-testid="chat-typing"
          className="absolute bottom-1.5 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border border-line bg-surface/95 px-3 py-1 text-xs text-teal shadow-popover md:left-5"
        >
          <TypingDots />
          <span className="truncate">{text}</span>
        </p>
      )}
    </div>
  );
}
