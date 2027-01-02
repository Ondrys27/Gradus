import type { ClientGuide } from "./types";

/**
 * Cursor (the desktop editor): remote MCP servers with OAuth (authorization
 * code + PKCE, dynamic client registration as a public client). Installs with
 * one click from its deep link; the link carries only the server address.
 */
export function cursorInstallLink(serverUrl: string, appName: string): string {
  const config = btoa(JSON.stringify({ url: serverUrl }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(
    appName.toLowerCase(),
  )}&config=${encodeURIComponent(config)}`;
}

export const cursor: ClientGuide = {
  key: "cursor",
  clientNames: ["cursor"],
  fallbackPlatform: "desktop",
  platforms: {
    desktop: {
      installLink: cursorInstallLink,
      steps: [
        { key: "install", picture: "install" },
        { key: "confirm", picture: "json" },
        { key: "connect", picture: "connect" },
      ],
    },
  },
};
