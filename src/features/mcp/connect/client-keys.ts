/**
 * The tiles of "Which AI do you use?" (38.2), in the order shown; the
 * guides are in `clients/`. `other` = any client that takes a remote MCP
 * server with OAuth, `none` = "I don't use an AI" (Grady is in the app).
 * Without imports: the analytics catalog reads it too.
 */
export const AI_CLIENT_KEYS = ["claude", "chatgpt", "mistral", "cursor"] as const;
export type AiClientKey = (typeof AI_CLIENT_KEYS)[number];

export const AI_CHOICE_KEYS = [...AI_CLIENT_KEYS, "other", "none"] as const;
export type AiChoiceKey = (typeof AI_CHOICE_KEYS)[number];
