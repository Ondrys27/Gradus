"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import {
  ArrowUpIcon,
  CircleHelpIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FlagIcon,
  GraduationCapIcon,
  ImageIcon,
  PaperclipIcon,
  SquareIcon,
  SquarePenIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { ActionCard } from "@/components/grady/action-card";
import { Grady } from "@/components/grady/grady";
import { NoticePager, NoticeSlide, queueKeyDown } from "@/components/grady/notice-queue";
import { useReportProblem } from "@/features/feedback/report-provider";
import { mightBeProblemReport } from "@/features/grady/problem-report";
import { gradyOverlay } from "@/features/grady/overlay-store";
import { SaveAnswerToNotes } from "@/features/notes/save-answer";
import { guide } from "@/features/tutorial/guide/guide-store";
import { isHowQuestion } from "@/features/tutorial/guide/question";
import { SuggestionCard, useSuggestionActions } from "@/components/grady/suggestion-card";
import {
  acceptedExtensions,
  kindOfName,
  MAX_FILES_PER_MESSAGE,
  type FileKind,
} from "@/features/grady/files";
import {
  chatFilePolicy,
  DEFAULT_GRADY_CHAT,
  type ChatFilePolicy,
} from "@/features/grady/chat-settings";
import { longDocumentNotice, type LongDocumentNotice } from "@/features/grady/long-document";
import type { ActionCard as Card } from "@/features/grady/actions";
import { MAX_MESSAGE_LENGTH, type Rating, type SuggestionKey } from "@/features/grady/protocol";
import {
  useGradyConversation,
  useGradyOverview,
  useGradySuggestions,
  useMarkSuggestionsSeen,
  useRateGradyMessage,
} from "@/features/grady/queries";
import { splitAnswer } from "@/features/grady/split-answer";
import { orderNotices } from "@/features/grady/notice-queue";
import { canRetryError, type ChatError, type useGradyChat } from "@/features/grady/use-grady-chat";
import { useNoticeQueue } from "@/features/grady/use-notice-queue";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useIsPhone, useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { TRANSITION } from "@/lib/motion";

type GradyPanelProps = {
  chat: ReturnType<typeof useGradyChat>;
  onClose: () => void;
};

/**
 * The chat panel: 420 × 620 px above the button on larger screens, the whole
 * screen on phones. Answers stream in as they are written.
 */
export function GradyPanel({ chat, onClose }: GradyPanelProps) {
  const t = useTranslations("grady");
  const tGuide = useTranslations("tutorial");
  const settings = useFormatSettings();
  const report = useReportProblem();
  const reduceMotion = useReducedMotionSafe();
  const isPhone = useIsPhone();
  const conversation = useGradyConversation(true);
  const overview = useGradyOverview(true);
  const noticed = useGradySuggestions();
  const markSeen = useMarkSuggestionsSeen();
  const rateMessage = useRateGradyMessage();
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  /** "Long document, I will read the first 20 pages" for the files picked (step 31.1). */
  const [longFiles, setLongFiles] = useState<Map<File, LongDocumentNotice>>(new Map());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { pending, error } = chat;
  const messages = conversation.data?.messages ?? [];
  const usage = overview.data?.usage;
  const fileUsage = overview.data?.files;
  // Files in the chat as the administration sets them (step 31.1); the defaults until it loads.
  const policy: ChatFilePolicy = overview.data?.chat ?? DEFAULT_FILE_POLICY;
  const suggestions = overview.data?.suggestions ?? [];
  const cards = noticed.data;
  // One notice at a time, the most urgent first, in a card of fixed height:
  // however many there are, the chat below keeps its room and never moves.
  const ordered = useMemo(() => orderNotices(cards ?? []), [cards]);
  const queue = useNoticeQueue(ordered);
  const busy = pending !== null;
  const actions = useSuggestionActions({
    ask: (prompt) => void chat.send(prompt),
    onNavigate: () => {
      if (isPhone) onClose();
    },
  });

  // Opening the panel shows what Grady noticed; the ring on the button stops.
  const unseen = (cards ?? []).filter((card) => !card.seen).map((card) => card.id);
  const unseenKey = unseen.join(",");
  useEffect(() => {
    if (unseenKey) markSeen.mutate(unseenKey.split(","));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the unseen set changes
  }, [unseenKey]);

  // Escape closes; focus goes to the input on larger screens (on phones it would pop the keyboard).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!isPhone) inputRef.current?.focus();
  }, [isPhone]);

  // Keep the newest line in view while the answer streams.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [
    messages.length,
    pending?.userText,
    pending?.actions?.length,
    pending?.progress,
    error,
  ]);

  // The input grows with the text, up to about five lines.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
  }, [draft]);

  async function submit(text: string, attached: File[]) {
    if (busy || (!text.trim() && !attached.length)) return;
    setDraft("");
    setFiles([]);
    const result = await chat.send(text, attached);
    if (result === "accepted") return;
    // Refused before it was saved (limit, connection): the text comes back to the input,
    // and the files too unless they were the reason.
    setDraft((current) => current || text);
    if (result === "refused") setFiles((current) => (current.length ? current : attached));
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(draft, files);
  };

  const onInputKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(draft, files);
    }
  };

  /** Checks picked, pasted or dropped files by name and size here; the server checks the content. */
  const addFiles = (picked: File[]) => {
    if (!picked.length) return;
    // Files switched off in the administration: say why instead of taking them.
    if (!policy.attachments) {
      chat.showError({ code: "attachmentsOff" });
      return;
    }
    let problem: ChatError["code"] | null = null;
    const accepted: File[] = [];
    for (const file of picked) {
      const kind = kindOfName(file.name);
      if (!kind || !policy.kinds.includes(kind)) problem = "fileType";
      else if (file.size > policy.maxBytes) problem = "fileTooLarge";
      else if (file.size > 0) accepted.push(file);
    }
    const next = [...files, ...accepted];
    if (next.length > MAX_FILES_PER_MESSAGE) problem = "tooManyFiles";
    const kept = next.slice(0, MAX_FILES_PER_MESSAGE);
    if (fileUsage && fileUsage.used + kept.length > fileUsage.limit) {
      chat.showError({ code: "fileLimit" });
      return;
    }
    setFiles(kept);
    if (problem) chat.showError({ code: problem });
    else chat.dismissError();
    void noticeLongFiles(accepted.filter((file) => kept.includes(file)));
  };

  /** Reads the new files' pages in the browser; a long one gets its notice under the chips. */
  const noticeLongFiles = async (added: File[]) => {
    const found = await Promise.all(
      added.map(async (file) => {
        const kind = kindOfName(file.name);
        if (!kind || kind === "png" || kind === "jpeg" || kind === "xlsx") return null;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const notice = longDocumentNotice(kind, bytes, policy);
          return notice ? ([file, notice] as const) : null;
        } catch {
          return null;
        }
      }),
    );
    const hits = found.filter((item) => item !== null);
    if (hits.length) setLongFiles((current) => new Map([...current, ...hits]));
  };

  const onPickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    addFiles(picked);
  };

  /** A file pasted into the input or dropped on the panel goes the same way as a picked one. */
  const onPasteFiles = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(event.clipboardData?.files ?? []);
    if (!pasted.length) return;
    event.preventDefault();
    if (!busy) addFiles(pasted);
  };
  const onDropFiles = (event: DragEvent<HTMLElement>) => {
    const dropped = Array.from(event.dataTransfer?.files ?? []);
    if (!dropped.length) return;
    event.preventDefault();
    if (!busy) addFiles(dropped);
  };
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
  };

  const errorText = error ? errorMessage(error) : null;

  function errorMessage(value: ChatError): string {
    switch (value.code) {
      case "limitReached":
        return t("error.limitReached", {
          limit: formatNumber(value.usage?.limit ?? usage?.limit ?? 0, {}, settings),
        });
      case "fileLimit":
        return t("error.fileLimit", { limit: formatNumber(fileUsage?.limit ?? 0, {}, settings) });
      case "fileTooLarge":
        return t("error.fileTooLarge", {
          max: formatNumber(policy.maxBytes / 1024 / 1024, {}, settings),
        });
      case "tooManyFiles":
        return t("error.tooManyFiles", { max: formatNumber(MAX_FILES_PER_MESSAGE, {}, settings) });
      default:
        return t(`error.${value.code}`);
    }
  }

  const showTyping = pending !== null && pending.userText === null;
  const waitedLong = useWaitedLong(pending !== null);
  const showChips = !busy && suggestions.length > 0 && files.length === 0;
  const canSend = !busy && (draft.trim().length > 0 || files.length > 0);

  return (
    <motion.section
      role="dialog"
      aria-modal={isPhone}
      aria-label={t("title")}
      initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
      transition={reduceMotion ? TRANSITION.none : TRANSITION.enter}
      style={{ transformOrigin: "bottom right" }}
      onDrop={onDropFiles}
      onDragOver={onDragOver}
      className={cn(
        "fixed z-overlay flex flex-col overflow-hidden bg-surface",
        // Phone: the whole screen, clear of the notch and the home indicator.
        "inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
        // Larger screens: 420 × 620 above the button, never taller than the window.
        "md:inset-auto md:right-6 md:bottom-[calc(24px+64px+16px)] md:h-[min(620px,calc(100dvh-24px-64px-16px-24px))] md:w-[420px] md:rounded-3xl md:border md:border-line-strong md:pt-0 md:pb-0 md:shadow-popover",
      )}
    >
      <header className="flex items-center gap-3 border-b border-line px-4 py-2">
        <Grady variant="head" size={40} state={busy ? "thinking" : "idle"} />
        <div className="@container min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">{t("title")}</h2>
          {/* On the narrowest phones the buttons leave no room for a subtitle. */}
          <p className="line-clamp-2 text-xs break-words text-ink-muted @max-[88px]:hidden">
            {usage
              ? t("usage", {
                  used: formatNumber(usage.used, {}, settings),
                  limit: formatNumber(usage.limit, {}, settings),
                })
              : t("subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={chat.reset}
          data-tutorial="grady-new-chat"
          disabled={busy || messages.length === 0}
          aria-label={t("newChat")}
          title={t("newChat")}
          className="grid size-11 place-items-center rounded-full text-ink-soft outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50 disabled:opacity-40"
        >
          <SquarePenIcon aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          data-testid="grady-tutorial"
          data-tutorial="grady-tutorial"
          onClick={() => {
            onClose();
            gradyOverlay.requestTutorial();
          }}
          aria-label={t("tutorial")}
          title={t("tutorial")}
          className="grid size-11 place-items-center rounded-full text-ink-soft outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50"
        >
          <GraduationCapIcon aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => report.open("jarvis")}
          data-tutorial="grady-report"
          aria-label={t("reportProblem")}
          title={t("reportProblem")}
          className="grid size-11 place-items-center rounded-full text-ink-soft outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50"
        >
          <FlagIcon aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          data-tutorial="grady-close"
          aria-label={t("close")}
          className="-mr-2 grid size-11 place-items-center rounded-full text-ink-soft outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50"
        >
          <XIcon aria-hidden className="size-5" />
        </button>
      </header>

      {queue.current && (
        <section
          aria-label={t("suggestion.heading")}
          data-testid="grady-noticed"
          data-tutorial="grady-noticed"
          tabIndex={0}
          onKeyDown={queueKeyDown(queue.previous, queue.next)}
          className="shrink-0 border-b border-line px-4 pt-1 pb-3 outline-none focus-visible:ring-3 focus-visible:ring-teal/50 focus-visible:ring-inset"
        >
          <div className="flex min-h-11 items-center justify-between gap-2 mouse:min-h-9">
            <h3 className="micro-label">{t("suggestion.heading")}</h3>
            <NoticePager
              index={queue.index}
              total={queue.total}
              onPrevious={queue.previous}
              onNext={queue.next}
              className="-mr-2"
            />
          </div>
          <NoticeSlide
            itemKey={queue.current.id}
            direction={queue.direction}
            swipe={isPhone && queue.total > 1}
            onPrevious={queue.previous}
            onNext={queue.next}
            className="h-32 mouse:h-28"
          >
            <ul className="h-full">
              <SuggestionCard
                suggestion={queue.current}
                busy={busy || actions.undoPending}
                onRun={(value) =>
                  void actions.run(value).catch(() => chat.showError({ code: "unknown" }))
                }
                onDismiss={actions.dismiss}
                className="h-full overflow-y-auto overscroll-contain"
              />
            </ul>
          </NoticeSlide>
        </section>
      )}

      <div
        ref={listRef}
        data-tutorial="grady-messages"
        aria-live="polite"
        aria-busy={busy}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {messages.length === 0 && !pending && <AssistantBubble text={t("greeting")} />}
        {conversation.isError && messages.length === 0 && (
          <p className="text-xs text-ink-muted">{t("loadFailed")}</p>
        )}
        {messages.map((message, index) =>
          message.role === "user" ? (
            <UserBubble
              key={message.id}
              text={message.content}
              files={message.attachments?.map((file) => ({ name: file.name, kind: file.kind }))}
            />
          ) : (
            <div key={message.id} className="flex flex-col gap-2">
              {message.actions?.length ? (
                <ActionCards
                  cards={message.actions}
                  onNavigate={() => {
                    if (isPhone) onClose();
                  }}
                />
              ) : null}
              {(message.content.trim() || !message.actions?.length) && (
                <AssistantAnswer
                  text={message.content}
                  fresh={chat.freshId === message.id}
                  rating={message.rating}
                  onRate={(rating) => rateMessage.mutate({ messageId: message.id, rating })}
                />
              )}
              {/* Grady files no reports himself: the usual form, with the page and a screenshot. */}
              {messages[index - 1]?.role === "user" &&
                mightBeProblemReport(messages[index - 1]?.content) && (
                  <button
                    type="button"
                    onClick={() => {
                      // On a phone the panel covers the page the report is about.
                      if (isPhone) onClose();
                      report.open("grady_chat");
                    }}
                    data-testid="grady-report-problem"
                    className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-pink/40 bg-pink/10 px-3.5 text-sm text-ink outline-none transition-colors hover:bg-pink/20 focus-visible:ring-3 focus-visible:ring-pink/50 mouse:min-h-9"
                  >
                    <FlagIcon aria-hidden className="size-4 text-pink" />
                    {t("reportProblem")}
                  </button>
                )}
              {/* An answer about using the app (30.8): Grady shows it on the screen too. */}
              {messages[index - 1]?.role === "user" && isHowQuestion(messages[index - 1]?.content ?? "") && (
                <button
                  type="button"
                  onClick={() => {
                    if (isPhone) onClose();
                    guide.ask(messages[index - 1]!.content, "chat");
                  }}
                  data-testid="grady-show-on-screen"
                  className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-teal/40 bg-teal/10 px-3.5 text-sm text-ink outline-none transition-colors hover:bg-teal/20 focus-visible:ring-3 focus-visible:ring-teal/50 mouse:min-h-9"
                >
                  <CircleHelpIcon aria-hidden className="size-4 text-teal" />
                  {tGuide("guide.showOnScreen")}
                </button>
              )}
            </div>
          ),
        )}
        {pending && (pending.userText || pending.fileNames.length > 0) && (
          <UserBubble
            text={pending.userText ?? ""}
            files={pending.fileNames.map((name) => ({ name, kind: null }))}
          />
        )}
        {pending?.actions?.length ? <ActionCards cards={pending.actions} /> : null}
        {showTyping && (
          <div className="flex flex-col items-start gap-1">
            <TypingDots label={t("typing")} />
            {(waitedLong || pending?.progress) && (
              <p role="status" className="pl-1 text-xs text-ink-muted">
                {waitedLong ? t("stillWorking") : pending?.progress}
              </p>
            )}
          </div>
        )}
        {errorText && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-pink/40 bg-pink/10 px-3.5 py-2.5 text-sm text-ink"
          >
            <p className="flex-1">{errorText}</p>
            {error && canRetryError(error.code) && (
              <button
                type="button"
                onClick={chat.retry}
                className="-my-1 min-h-11 shrink-0 rounded-full px-3 text-sm font-medium text-ink underline outline-none focus-visible:ring-3 focus-visible:ring-pink/50 mouse:min-h-8"
              >
                {t("error.retry")}
              </button>
            )}
            <button
              type="button"
              onClick={chat.dismissError}
              aria-label={t("error.dismiss")}
              className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-soft outline-none focus-visible:ring-3 focus-visible:ring-pink/50"
            >
              <XIcon aria-hidden className="size-4" />
            </button>
          </div>
        )}
      </div>

      {showChips && (
        <div aria-label={t("suggestions")} role="group" data-tutorial="grady-chips" className="flex flex-wrap gap-2 px-4 pb-2">
          {suggestions.map((key: SuggestionKey) => (
            <button
              key={key}
              type="button"
              onClick={() => void submit(t(`chip.${key}`), [])}
              className="min-h-11 rounded-full border border-teal/40 bg-teal/10 px-3.5 text-left text-sm text-ink outline-none transition-colors hover:bg-teal/20 focus-visible:ring-3 focus-visible:ring-teal/50 mouse:min-h-9"
            >
              {t(`chip.${key}`)}
            </button>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <ul aria-label={t("files.selected")} className="flex flex-wrap gap-2 px-3 pt-3">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex max-w-full items-center gap-1.5 rounded-full border border-line bg-canvas py-1 pr-1 pl-3 text-xs text-ink"
            >
              <span className="max-w-48 truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                aria-label={t("files.remove", { name: file.name })}
                className="grid size-11 place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-teal/50 mouse:size-7"
              >
                <XIcon aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {files.some((file) => longFiles.has(file)) && (
        <ul className="flex flex-col gap-0.5 px-4 pt-1.5 text-xs text-ink-soft" aria-live="polite">
          {files.map((file, index) => {
            const notice = longFiles.get(file);
            if (!notice) return null;
            return (
              <li key={`${file.name}-${index}`}>
                {notice.kind === "pages"
                  ? t("files.longPages", {
                      name: file.name,
                      pages: formatNumber(notice.pages, {}, settings),
                      chars: formatNumber(policy.maxChars, {}, settings),
                    })
                  : t("files.longChars", {
                      name: file.name,
                      chars: formatNumber(notice.chars, {}, settings),
                    })}
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-line px-3 py-3">
        {/* Files switched off in the administration: no paperclip (step 31.1). */}
        {policy.attachments && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={acceptedExtensions(policy.kinds).join(",")}
              onChange={onPickFiles}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-tutorial="grady-attach"
              disabled={busy || files.length >= MAX_FILES_PER_MESSAGE}
              aria-label={t("files.attach")}
              title={t("files.hint", {
                max: formatNumber(MAX_FILES_PER_MESSAGE, {}, settings),
                size: formatNumber(policy.maxBytes / 1024 / 1024, {}, settings),
              })}
              className="grid size-11 shrink-0 place-items-center rounded-full text-ink-soft outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50 disabled:opacity-40"
            >
              <PaperclipIcon aria-hidden className="size-5" />
            </button>
          </>
        )}
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onInputKey}
          onPaste={onPasteFiles}
          data-tutorial="grady-input"
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          aria-label={t("inputLabel")}
          placeholder={t("placeholder")}
          className="min-h-11 flex-1 resize-none rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-base text-ink outline-none placeholder:text-ink-muted focus-visible:border-teal/60 focus-visible:ring-3 focus-visible:ring-teal/30 md:text-sm"
        />
        {busy ? (
          <button
            type="button"
            onClick={chat.stop}
            data-testid="grady-stop"
            aria-label={t("stop")}
            title={t("stop")}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-hover text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/50"
          >
            <SquareIcon aria-hidden className="size-4 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            data-tutorial="grady-send"
            disabled={!canSend}
            aria-label={t("send")}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-violet text-on-violet outline-none transition-opacity focus-visible:ring-3 focus-visible:ring-violet/50 disabled:opacity-40"
          >
            <ArrowUpIcon aria-hidden className="size-5" />
          </button>
        )}
      </form>
    </motion.section>
  );
}

/** Grady's changes from one answer, above its text. */
function ActionCards({ cards, onNavigate }: { cards: Card[]; onNavigate?: () => void }) {
  return (
    <div className="flex max-w-[92%] flex-col gap-2">
      {cards.map((card) => (
        <ActionCard key={card.id} card={card} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

/** Grady speaks from the left, marked by a teal edge; a rated answer keeps a thumb row. */
/** How long a turn runs before Grady says it takes a while. */
const STILL_WORKING_MS = 20_000;

/** True once a turn has run for STILL_WORKING_MS. */
function useWaitedLong(active: boolean): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!active) {
      setWaited(false);
      return;
    }
    const timer = setTimeout(() => setWaited(true), STILL_WORKING_MS);
    return () => clearTimeout(timer);
  }, [active]);
  return waited;
}

/** Gap between the bubbles of one long answer. */
const BUBBLE_GAP_S = 0.45;

/**
 * A finished answer: a long one comes as up to three bubbles, shortly one
 * after another; the thumbs and "Save to notes" belong to the last. The text
 * is in the page whole from the start (a screen reader reads it once).
 */
function AssistantAnswer({
  text,
  fresh,
  rating,
  onRate,
}: {
  text: string;
  fresh: boolean;
  rating?: Rating | null;
  onRate: (rating: Rating) => void;
}) {
  const reduceMotion = useReducedMotionSafe();
  const parts = splitAnswer(text);
  return (
    <>
      {parts.map((part, index) => {
        const last = index === parts.length - 1;
        const bubble = (
          <AssistantBubble
            text={part}
            rating={last ? rating : undefined}
            onRate={last ? onRate : undefined}
            savable={last}
            noteText={last ? text : undefined}
          />
        );
        if (!fresh || reduceMotion) return <div key={index}>{bubble}</div>;
        return (
          <motion.div
            key={index}
            initial={{ opacity: 0, scale: 0.92, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ ...TRANSITION.enter, delay: index * BUBBLE_GAP_S }}
            style={{ transformOrigin: "bottom left" }}
          >
            {bubble}
          </motion.div>
        );
      })}
    </>
  );
}

function AssistantBubble({
  text,
  rating,
  onRate,
  savable = false,
  noteText,
}: {
  noteText?: string;
  text: string;
  rating?: Rating | null;
  onRate?: (rating: Rating) => void;
  /** A finished answer: "Save to notes" next to the thumbs. */
  savable?: boolean;
}) {
  const t = useTranslations("grady");
  return (
    <div className={cn("flex flex-col items-start gap-1", savable ? "max-w-[92%]" : "max-w-[88%]")}>
      <div className="rounded-2xl rounded-tl-md border-l-[3px] border-teal bg-surface-hover px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink">
        {text}
      </div>
      {onRate && (
        <div className="flex w-full flex-wrap items-center gap-0.5 pl-1">
          <button
            type="button"
            onClick={() => onRate("up")}
            aria-pressed={rating === "up"}
            aria-label={t("rate.up")}
            title={t("rate.up")}
            className={cn(
              "grid size-9 place-items-center rounded-full outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50 mouse:size-7",
              rating === "up" ? "text-green" : "text-ink-muted",
            )}
          >
            <ThumbsUpIcon aria-hidden className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRate("down")}
            aria-pressed={rating === "down"}
            aria-label={t("rate.down")}
            title={t("rate.down")}
            className={cn(
              "grid size-9 place-items-center rounded-full outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-teal/50 mouse:size-7",
              rating === "down" ? "text-pink" : "text-ink-muted",
            )}
          >
            <ThumbsDownIcon aria-hidden className="size-3.5" />
          </button>
          {savable && <SaveAnswerToNotes text={noteText ?? text} />}
        </div>
      )}
    </div>
  );
}

const FILE_ICONS: Record<FileKind, LucideIcon> = {
  pdf: FileTextIcon,
  docx: FileTextIcon,
  txt: FileTextIcon,
  csv: FileSpreadsheetIcon,
  xlsx: FileSpreadsheetIcon,
  png: ImageIcon,
  jpeg: ImageIcon,
};

/** The user's messages sit on the right in violet, their files above the text. */
function UserBubble({
  text,
  files,
}: {
  text: string;
  files?: { name: string; kind: FileKind | null }[];
}) {
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1.5 self-end">
      {files && files.length > 0 && (
        <ul className="flex flex-wrap justify-end gap-1.5">
          {files.map((file, index) => {
            const Icon = file.kind ? FILE_ICONS[file.kind] : PaperclipIcon;
            return (
              <li
                key={`${file.name}-${index}`}
                className="flex max-w-full items-center gap-1.5 rounded-full border border-violet/50 bg-violet/15 px-2.5 py-1 text-xs text-ink"
              >
                <Icon aria-hidden className="size-3.5 shrink-0 text-violet" />
                <span className="max-w-44 truncate">{file.name}</span>
              </li>
            );
          })}
        </ul>
      )}
      {text && (
        <div className="rounded-2xl rounded-br-md bg-violet px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-on-violet">
          {text}
        </div>
      )}
    </div>
  );
}

function TypingDots({ label }: { label: string }) {
  const reduceMotion = useReducedMotionSafe();
  return (
    <div
      role="status"
      aria-label={label}
      className="flex items-center gap-1.5 self-start rounded-2xl rounded-tl-md border-l-[3px] border-teal bg-surface-hover px-4 py-3.5"
    >
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          aria-hidden
          className="size-2 rounded-full bg-teal"
          animate={reduceMotion ? { opacity: 0.8 } : { y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: 0.9, repeat: Infinity, ease: "easeInOut", delay: index * 0.15 }
          }
        />
      ))}
    </div>
  );
}

/** Files in the chat before the overview arrives: what the server takes by default. */
const DEFAULT_FILE_POLICY: ChatFilePolicy = chatFilePolicy(DEFAULT_GRADY_CHAT);
