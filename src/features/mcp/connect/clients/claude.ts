import type { ClientGuide } from "./types";

/**
 * Claude (claude.ai, the desktop app, the phone apps): custom connectors with
 * OAuth, added on the web or in the desktop app; the phone apps use what was
 * added there. Verified against our server, see docs/mcp-klienti.md.
 */
export const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";

/** The documented link that opens "Add custom connector" with the name and address filled in. */
export function claudePrefillLink(serverUrl: string, appName: string): string {
  return `${CLAUDE_CONNECTORS_URL}?modal=add-custom-connector&connectorName=${encodeURIComponent(
    appName,
  )}&connectorUrl=${encodeURIComponent(serverUrl)}`;
}

export const claude: ClientGuide = {
  key: "claude",
  clientNames: ["claude"],
  fallbackPlatform: "web",
  platforms: {
    web: {
      settingsUrl: CLAUDE_CONNECTORS_URL,
      prefillLink: claudePrefillLink,
      steps: [
        { key: "settings", picture: "settings" },
        { key: "add", picture: "add" },
        { key: "paste", picture: "paste" },
        { key: "connect", picture: "connect" },
        { key: "enable", picture: "enable" },
      ],
    },
    desktop: {
      steps: [
        { key: "settings", picture: "settings" },
        { key: "add", picture: "add" },
        { key: "paste", picture: "paste" },
        { key: "connect", picture: "connect" },
        { key: "enable", picture: "enable" },
      ],
    },
    mobile: {
      usesElsewhere: true,
      settingsUrl: CLAUDE_CONNECTORS_URL,
      steps: [
        { key: "elsewhere", picture: "elsewhere" },
        { key: "appears", picture: "appears" },
        { key: "enable", picture: "enable" },
      ],
    },
  },
};
