import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { INSTALL_GUIDES, UI_LABELS } from "./guides";
import { INSTALL_PLATFORMS } from "./platform";

type Messages = { [key: string]: string | Messages };
function lookup(messages: Messages, key: string): string | undefined {
  let node: string | Messages | undefined = messages;
  for (const part of key.split(".")) node = typeof node === "object" ? node[part] : undefined;
  return typeof node === "string" ? node : undefined;
}

describe("the install guides", () => {
  it("cover every platform with a few steps that end on the home screen", () => {
    for (const platform of INSTALL_PLATFORMS) {
      const steps = INSTALL_GUIDES[platform];
      expect(steps.length).toBeGreaterThanOrEqual(3);
      expect(steps.length).toBeLessThanOrEqual(4);
      expect(steps.at(-1)?.picture.kind).toBe("done");
      expect(new Set(steps.map((step) => step.key)).size).toBe(steps.length);
    }
  });

  it.each([
    ["cs", cs],
    ["en", en],
  ] as const)("have every text in %s", (_locale, messages) => {
    const missing: string[] = [];
    for (const platform of INSTALL_PLATFORMS) {
      const base = `pwa.guide.platforms.${platform}`;
      if (!lookup(messages as Messages, `${base}.name`)) missing.push(`${base}.name`);
      for (const step of INSTALL_GUIDES[platform]) {
        if (!lookup(messages as Messages, `${base}.steps.${step.key}`)) missing.push(`${base}.steps.${step.key}`);
      }
    }
    for (const label of [...UI_LABELS, "cancel"]) {
      if (!lookup(messages as Messages, `pwa.ui.${label}`)) missing.push(`pwa.ui.${label}`);
    }
    expect(missing).toEqual([]);
  });

  it("use only labels the pictures know", () => {
    const known = new Set<string>(UI_LABELS);
    for (const steps of Object.values(INSTALL_GUIDES)) {
      for (const { picture } of steps) {
        const labels =
          picture.kind === "menu"
            ? [...picture.items, picture.mark]
            : picture.kind === "confirm"
              ? [picture.title, picture.action, ...(picture.toggle ? [picture.toggle] : [])]
              : picture.kind === "menubar"
                ? [...picture.menus, picture.open, ...picture.items, picture.mark]
                : [];
        for (const label of labels) expect(known.has(label), label).toBe(true);
      }
    }
  });
});
