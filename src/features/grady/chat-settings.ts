/**
 * The chat's own settings (step 31.1), as the owner sets them in the
 * administration (AI and Grady → Chat, app_settings 'grady_chat'): files in
 * the chat on or off, which types, how much of a document is read, the model
 * of messages with a file, the cap of one message and of one conversation a
 * day. Pure: what the stored value means, its defaults and the form. The
 * read with its 30-second cache is in server/chat-settings.ts; the model of
 * the chat itself stays in 'grady_models' (model-settings.ts).
 *
 * Why these numbers: docs/ai-naklady-chat.md (an ordinary message should cost
 * under 0.01 USD, a message with a file under 0.05 USD).
 */
import { z } from "zod";
import { AI_MODELS, type AiModelKey } from "@/config/costs";
import { FILE_KINDS, MAX_FILE_BYTES, type FileKind } from "./files";
import { aiModelByKey } from "./models";

/** What an ordinary chat message should cost at most (docs/ai-naklady-chat.md). */
export const CHAT_MESSAGE_TARGET_USD = 0.01;
/** What a chat message with a file should cost at most. */
export const CHAT_ATTACHMENT_TARGET_USD = 0.05;

export const CHAT_LIMITS = {
  maxPages: { min: 1, max: 200 },
  maxChars: { min: 1000, max: 60_000 },
  maxFileMb: { min: 1, max: MAX_FILE_BYTES / 1024 / 1024 },
  messageCapUsd: { min: 0.005, max: 5 },
  conversationDayCapUsd: { min: 0.01, max: 100 },
} as const;

export type GradyChatSettings = {
  /** Files in the chat at all; off = no paperclip and the server refuses files. */
  attachments: boolean;
  /** The types a user may attach (by content, server/file-type.ts). */
  fileKinds: FileKind[];
  /** A PDF is read up to this page; the rest is left out with a note. */
  maxPages: number;
  /** A document is read up to this many characters. */
  maxChars: number;
  /** The largest file, MB (never above the bucket's 10 MB). */
  maxFileMb: number;
  /** The model of a message with a file (reading it is cheap work). */
  attachmentModel: AiModelKey;
  /** The most one message may cost: above it the context is cut or a cheaper model answers. */
  messageCapUsd: number;
  /** The most one conversation may cost a person a day; null = no cap. */
  conversationDayCapUsd: number | null;
  source: "database" | "default";
};

export const DEFAULT_GRADY_CHAT: GradyChatSettings = {
  attachments: true,
  fileKinds: [...FILE_KINDS],
  maxPages: 20,
  maxChars: 15_000,
  maxFileMb: 10,
  attachmentModel: "haiku",
  messageCapUsd: CHAT_ATTACHMENT_TARGET_USD,
  conversationDayCapUsd: 0.5,
  source: "default",
};

const KEY = /^[a-z][a-z0-9_]{0,39}$/;

/** The stored value: its shape only (valid_grady_chat() checks the same). */
export const storedGradyChatSchema = z
  .object({
    attachments: z.boolean(),
    file_kinds: z.array(z.string().regex(/^[a-z]{2,10}$/)).max(20),
    max_pages: z.number().int().min(CHAT_LIMITS.maxPages.min).max(CHAT_LIMITS.maxPages.max),
    max_chars: z.number().int().min(CHAT_LIMITS.maxChars.min).max(CHAT_LIMITS.maxChars.max),
    max_file_mb: z.number().int().min(CHAT_LIMITS.maxFileMb.min).max(CHAT_LIMITS.maxFileMb.max),
    attachment_model: z.string().regex(KEY),
    message_cap_usd: z
      .number()
      .min(CHAT_LIMITS.messageCapUsd.min)
      .max(CHAT_LIMITS.messageCapUsd.max),
    conversation_day_cap_usd: z
      .number()
      .min(CHAT_LIMITS.conversationDayCapUsd.min)
      .max(CHAT_LIMITS.conversationDayCapUsd.max)
      .nullable(),
  })
  .strict();
export type StoredGradyChat = z.infer<typeof storedGradyChatSchema>;

const isKind = (value: string): value is FileKind => (FILE_KINDS as readonly string[]).includes(value);

/**
 * The settings from the stored value, and what in it could not be used (for
 * the error log). An unknown type is left out, an unknown model falls back
 * to the default, an unreadable value is the defaults.
 */
export function resolveGradyChat(stored: unknown): { settings: GradyChatSettings; problems: string[] } {
  if (stored === null || stored === undefined) return { settings: DEFAULT_GRADY_CHAT, problems: [] };
  const parsed = storedGradyChatSchema.safeParse(stored);
  if (!parsed.success) return { settings: DEFAULT_GRADY_CHAT, problems: ["unreadable"] };
  const value = parsed.data;
  const problems: string[] = [];
  const fileKinds = value.file_kinds.filter(isKind);
  if (fileKinds.length !== value.file_kinds.length) problems.push("unknown_file_kind");
  let attachmentModel = DEFAULT_GRADY_CHAT.attachmentModel;
  const model = aiModelByKey(value.attachment_model);
  if (model) attachmentModel = model.key;
  else problems.push(`unknown_model:${value.attachment_model}`);
  return {
    settings: {
      attachments: value.attachments,
      fileKinds: [...new Set(fileKinds)],
      maxPages: value.max_pages,
      maxChars: value.max_chars,
      maxFileMb: value.max_file_mb,
      attachmentModel,
      messageCapUsd: value.message_cap_usd,
      conversationDayCapUsd: value.conversation_day_cap_usd,
      source: "database",
    },
    problems,
  };
}

// ---------------------------------------------------------------------------
// The administration's form
// ---------------------------------------------------------------------------

const modelKeys = AI_MODELS.map((model) => model.key) as [AiModelKey, ...AiModelKey[]];

export const gradyChatFormSchema = z
  .object({
    attachments: z.boolean(),
    fileKinds: z.array(z.enum(FILE_KINDS)).max(FILE_KINDS.length),
    maxPages: z.number().int().min(CHAT_LIMITS.maxPages.min).max(CHAT_LIMITS.maxPages.max),
    maxChars: z.number().int().min(CHAT_LIMITS.maxChars.min).max(CHAT_LIMITS.maxChars.max),
    maxFileMb: z.number().int().min(CHAT_LIMITS.maxFileMb.min).max(CHAT_LIMITS.maxFileMb.max),
    attachmentModel: z.enum(modelKeys),
    messageCapUsd: z
      .number()
      .min(CHAT_LIMITS.messageCapUsd.min)
      .max(CHAT_LIMITS.messageCapUsd.max),
    conversationDayCapUsd: z
      .number()
      .min(CHAT_LIMITS.conversationDayCapUsd.min)
      .max(CHAT_LIMITS.conversationDayCapUsd.max)
      .nullable(),
  })
  .strict();
export type GradyChatForm = z.infer<typeof gradyChatFormSchema>;

export function toGradyChatForm(settings: GradyChatSettings): GradyChatForm {
  return {
    attachments: settings.attachments,
    fileKinds: [...settings.fileKinds],
    maxPages: settings.maxPages,
    maxChars: settings.maxChars,
    maxFileMb: settings.maxFileMb,
    attachmentModel: settings.attachmentModel,
    messageCapUsd: settings.messageCapUsd,
    conversationDayCapUsd: settings.conversationDayCapUsd,
  };
}

/** Cents of a cent are noise: the caps keep three decimals. */
const usd = (value: number) => Math.round(value * 1000) / 1000;

export function toStoredGradyChat(form: GradyChatForm): StoredGradyChat {
  return {
    attachments: form.attachments,
    file_kinds: FILE_KINDS.filter((kind) => form.fileKinds.includes(kind)),
    max_pages: form.maxPages,
    max_chars: form.maxChars,
    max_file_mb: form.maxFileMb,
    attachment_model: form.attachmentModel,
    message_cap_usd: usd(form.messageCapUsd),
    conversation_day_cap_usd:
      form.conversationDayCapUsd === null ? null : usd(form.conversationDayCapUsd),
  };
}

// ---------------------------------------------------------------------------
// What the panel needs to know
// ---------------------------------------------------------------------------

/** The part of the settings the chat panel uses (GET /api/grady overview). */
export type ChatFilePolicy = {
  attachments: boolean;
  kinds: FileKind[];
  maxBytes: number;
  maxPages: number;
  maxChars: number;
};

export function chatFilePolicy(settings: GradyChatSettings): ChatFilePolicy {
  return {
    attachments: settings.attachments && settings.fileKinds.length > 0,
    kinds: settings.fileKinds,
    maxBytes: Math.min(MAX_FILE_BYTES, settings.maxFileMb * 1024 * 1024),
    maxPages: settings.maxPages,
    maxChars: settings.maxChars,
  };
}
