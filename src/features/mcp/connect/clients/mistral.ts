import type { ClientGuide } from "./types";

/**
 * Mistral Le Chat: custom MCP connectors with OAuth 2.1 and dynamic client
 * registration, added on the web by the account's administrator (a personal
 * account is its own administrator). Not tried against our server end to
 * end, see docs/mcp-klienti.md.
 */
export const LE_CHAT_URL = "https://chat.mistral.ai/";

export const mistral: ClientGuide = {
  key: "mistral",
  clientNames: ["mistral", "le chat"],
  fallbackPlatform: "web",
  platforms: {
    web: {
      settingsUrl: LE_CHAT_URL,
      steps: [
        { key: "connectors", picture: "settings" },
        { key: "add", picture: "add" },
        { key: "paste", picture: "paste" },
        { key: "connect", picture: "connect" },
      ],
    },
    mobile: {
      usesElsewhere: true,
      settingsUrl: LE_CHAT_URL,
      steps: [
        { key: "elsewhere", picture: "elsewhere" },
        { key: "appears", picture: "appears" },
      ],
    },
  },
};
