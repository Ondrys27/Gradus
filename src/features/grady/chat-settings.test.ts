import { describe, expect, it } from "vitest";
import {
  chatFilePolicy,
  DEFAULT_GRADY_CHAT,
  gradyChatFormSchema,
  resolveGradyChat,
  storedGradyChatSchema,
  toGradyChatForm,
  toStoredGradyChat,
} from "./chat-settings";
import { FILE_KINDS } from "./files";

describe("the chat's settings (31.1)", () => {
  it("starts with files on and the limits of the plan", () => {
    expect(DEFAULT_GRADY_CHAT).toMatchObject({
      attachments: true,
      maxPages: 20,
      maxChars: 15_000,
      attachmentModel: "haiku",
      messageCapUsd: 0.05,
    });
    expect(resolveGradyChat(null).settings).toBe(DEFAULT_GRADY_CHAT);
  });

  it("round-trips the form through the stored value", () => {
    const form = { ...toGradyChatForm(DEFAULT_GRADY_CHAT), attachments: false, conversationDayCapUsd: null };
    expect(gradyChatFormSchema.parse(form)).toEqual(form);
    const stored = toStoredGradyChat(form);
    expect(storedGradyChatSchema.parse(stored)).toEqual(stored);
    expect(resolveGradyChat(stored)).toEqual({
      settings: { ...form, source: "database" },
      problems: [],
    });
  });

  it("falls back for what the code no longer knows", () => {
    const stored = toStoredGradyChat(toGradyChatForm(DEFAULT_GRADY_CHAT));
    const { settings, problems } = resolveGradyChat({
      ...stored,
      file_kinds: ["pdf", "heic"],
      attachment_model: "gpt",
    });
    expect(settings.fileKinds).toEqual(["pdf"]);
    expect(settings.attachmentModel).toBe("haiku");
    expect(problems).toEqual(["unknown_file_kind", "unknown_model:gpt"]);
    expect(resolveGradyChat({ attachments: 1 })).toEqual({
      settings: DEFAULT_GRADY_CHAT,
      problems: ["unreadable"],
    });
  });

  it("tells the panel files are off when no type is left", () => {
    expect(chatFilePolicy(DEFAULT_GRADY_CHAT)).toEqual({
      attachments: true,
      kinds: [...FILE_KINDS],
      maxBytes: 10 * 1024 * 1024,
      maxPages: 20,
      maxChars: 15_000,
    });
    expect(chatFilePolicy({ ...DEFAULT_GRADY_CHAT, fileKinds: [] }).attachments).toBe(false);
    expect(chatFilePolicy({ ...DEFAULT_GRADY_CHAT, maxFileMb: 2 }).maxBytes).toBe(2 * 1024 * 1024);
  });
});
