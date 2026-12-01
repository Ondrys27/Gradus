import type { InstallPlatform } from "./platform";

/**
 * The install guides as data (32.5): for each browser its steps, each with
 * the picture drawn next to it (step-picture.tsx). Step texts are in the
 * translations under `pwa.guide.platforms.<platform>.steps.<key>`; words the
 * browser itself shows ("Add to Home Screen") under `pwa.ui.<label>`, in the
 * language the browser shows them in.
 */

/** Buttons of a browser's toolbar, drawn as lucide icons. */
export type ToolIcon = "back" | "forward" | "share" | "book" | "tabs" | "more" | "menu" | "install" | "star" | "home";

/** Words a browser or the system shows; texts in `pwa.ui.<label>`. */
export const UI_LABELS = [
  "share",
  "copy",
  "addBookmark",
  "addToHomeScreen",
  "add",
  "newTab",
  "history",
  "installApp",
  "install",
  "addPageTo",
  "homeScreen",
  "bookmarks",
  "file",
  "edit",
  "view",
  "newWindow",
  "addToDock",
  "installGradus",
  "openAsWebApp",
] as const;
export type UiLabel = (typeof UI_LABELS)[number];

export type StepPicture =
  /** The toolbar of a phone browser (top or bottom) or a computer's address bar, one button marked. */
  | { kind: "toolbar"; at: "top" | "bottom"; icons: readonly ToolIcon[]; mark: ToolIcon }
  /** A menu or share sheet, one row marked. */
  | { kind: "menu"; at: "sheet" | "dropdown"; items: readonly UiLabel[]; mark: UiLabel }
  /** The browser's confirmation, its button marked. */
  | { kind: "confirm"; title: UiLabel; action: UiLabel; toggle?: UiLabel }
  /** The menu bar of a Mac with an open menu. */
  | { kind: "menubar"; menus: readonly UiLabel[]; open: UiLabel; items: readonly UiLabel[]; mark: UiLabel }
  /** The home screen (or the dock) with the new icon. */
  | { kind: "done" };

export type GuideStep = { key: string; picture: StepPicture };

const DONE: GuideStep = { key: "done", picture: { kind: "done" } };

export const INSTALL_GUIDES: Record<InstallPlatform, readonly GuideStep[]> = {
  "ios-safari": [
    {
      key: "share",
      picture: { kind: "toolbar", at: "bottom", icons: ["back", "forward", "share", "book", "tabs"], mark: "share" },
    },
    {
      key: "add",
      picture: { kind: "menu", at: "sheet", items: ["copy", "addBookmark", "addToHomeScreen"], mark: "addToHomeScreen" },
    },
    { key: "confirm", picture: { kind: "confirm", title: "addToHomeScreen", action: "add", toggle: "openAsWebApp" } },
    DONE,
  ],
  "ios-chrome": [
    { key: "share", picture: { kind: "toolbar", at: "top", icons: ["share"], mark: "share" } },
    {
      key: "add",
      picture: { kind: "menu", at: "sheet", items: ["copy", "addBookmark", "addToHomeScreen"], mark: "addToHomeScreen" },
    },
    { key: "confirm", picture: { kind: "confirm", title: "addToHomeScreen", action: "add" } },
    DONE,
  ],
  "android-chrome": [
    { key: "menu", picture: { kind: "toolbar", at: "top", icons: ["home", "tabs", "more"], mark: "more" } },
    {
      key: "add",
      picture: { kind: "menu", at: "dropdown", items: ["newTab", "history", "addToHomeScreen"], mark: "addToHomeScreen" },
    },
    { key: "confirm", picture: { kind: "confirm", title: "installApp", action: "install" } },
    DONE,
  ],
  samsung: [
    {
      key: "menu",
      picture: { kind: "toolbar", at: "bottom", icons: ["back", "forward", "home", "tabs", "menu"], mark: "menu" },
    },
    { key: "add", picture: { kind: "menu", at: "sheet", items: ["bookmarks", "addPageTo"], mark: "addPageTo" } },
    { key: "home", picture: { kind: "menu", at: "sheet", items: ["bookmarks", "homeScreen"], mark: "homeScreen" } },
    DONE,
  ],
  "mac-safari": [
    {
      key: "file",
      picture: {
        kind: "menubar",
        menus: ["file", "edit", "view"],
        open: "file",
        items: ["newWindow", "share", "addToDock"],
        mark: "addToDock",
      },
    },
    { key: "confirm", picture: { kind: "confirm", title: "addToDock", action: "add" } },
    DONE,
  ],
  "desktop-chromium": [
    { key: "icon", picture: { kind: "toolbar", at: "top", icons: ["install", "star"], mark: "install" } },
    { key: "confirm", picture: { kind: "confirm", title: "installGradus", action: "install" } },
    DONE,
  ],
};
