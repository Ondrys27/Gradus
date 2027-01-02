import type { ClientGuide } from "./types";

/**
 * "Another AI": the general way for any client that takes a remote MCP
 * server with OAuth. The same three steps on every device: find where it
 * adds MCP servers or connectors, paste the address, sign in to Gradus.
 */
const steps = [
  { key: "find", picture: "settings" },
  { key: "paste", picture: "paste" },
  { key: "connect", picture: "connect" },
] as const;

export const other: ClientGuide = {
  key: "other",
  clientNames: [],
  fallbackPlatform: "web",
  platforms: {
    web: { steps },
    desktop: { steps },
    mobile: { steps },
  },
};
