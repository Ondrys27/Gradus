/**
 * One AI assistant the window can guide people through (38.2). The guides
 * are data, one file per service, never written into a component: which
 * devices the service connects a remote MCP server on, the steps for each
 * (texts in `mcp.clients.<key>.platforms.<platform>.steps.<step>`), the
 * small drawing of each step, a direct link to its settings where one
 * exists, and an install link where the service offers one-click setup.
 * What was verified about each service, when and where is in
 * docs/mcp-klienti.md.
 */

/** Where people use the service; the guide opens on the device at hand. */
export const CONNECT_PLATFORMS = ["web", "desktop", "mobile"] as const;
export type ConnectPlatform = (typeof CONNECT_PLATFORMS)[number];

/**
 * The drawings a step can show, drawn from the app's own tokens (never a
 * screenshot of the other product, so nothing goes stale with their design).
 */
export type StepPicture =
  /** A settings menu with the connectors entry lit. */
  | "settings"
  /** The "add a custom connector / server" button. */
  | "add"
  /** A name and the server address in two fields, with the confirm button. */
  | "paste"
  /** The connect button and the Gradus sign-in under it. */
  | "connect"
  /** The connector switched on inside a chat. */
  | "enable"
  /** A switch to turn on first (developer mode and the like). */
  | "toggle"
  /** "Do this once on a computer", for phones that only use what was added elsewhere. */
  | "elsewhere"
  /** The connector appearing on its own with a tick. */
  | "appears"
  /** A settings file with the server address in it. */
  | "json"
  /** One-click install from a link. */
  | "install";

export type GuideStep = {
  /** The text's key under the platform's `steps`. */
  key: string;
  picture: StepPicture;
};

export type PlatformGuide = {
  steps: readonly GuideStep[];
  /** A direct link to the place where the server is added, when the service has one. */
  settingsUrl?: string;
  /**
   * A link that opens that place with the name and address already filled
   * in (the service documents it), preferred over `settingsUrl`; a web link,
   * opened in a new tab.
   */
  prefillLink?: (serverUrl: string, appName: string) => string;
  /**
   * A link that installs the server with one click, built from the server
   * address and the app's name (an app-scheme link, opened in the same tab).
   */
  installLink?: (serverUrl: string, appName: string) => string;
  /** This platform can only use a connection added on another device. */
  usesElsewhere?: boolean;
};

export type ClientGuide = {
  key: string;
  /** The platforms the service is used on, in the order of the tabs. */
  platforms: Partial<Record<ConnectPlatform, PlatformGuide>>;
  /** The device picked when the one at hand has no guide of its own. */
  fallbackPlatform: ConnectPlatform;
  /**
   * How the service names itself to the server when it connects (the
   * `client_name` of its registration), so a live connection can be matched
   * to a tile; lower case, compared as a prefix.
   */
  clientNames: readonly string[];
};
