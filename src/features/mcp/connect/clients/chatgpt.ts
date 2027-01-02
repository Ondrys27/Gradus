import type { ClientGuide } from "./types";

/**
 * ChatGPT: custom MCP servers with OAuth (dynamic client registration or a
 * client metadata document), added on the web as a plugin. Available on the
 * Business and Enterprise / Edu plans; the tile says so. Not tried against
 * our server end to end, see docs/mcp-klienti.md.
 */
export const CHATGPT_PLUGINS_URL = "https://chatgpt.com/plugins";

export const chatgpt: ClientGuide = {
  key: "chatgpt",
  clientNames: ["chatgpt", "openai"],
  fallbackPlatform: "web",
  platforms: {
    web: {
      settingsUrl: CHATGPT_PLUGINS_URL,
      steps: [
        { key: "plugins", picture: "settings" },
        { key: "add", picture: "add" },
        { key: "paste", picture: "paste" },
        { key: "connect", picture: "connect" },
      ],
    },
    mobile: {
      usesElsewhere: true,
      settingsUrl: CHATGPT_PLUGINS_URL,
      steps: [
        { key: "elsewhere", picture: "elsewhere" },
        { key: "appears", picture: "appears" },
      ],
    },
  },
};
