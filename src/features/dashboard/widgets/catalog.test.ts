import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { WIDGET_KEYS, WIDGETS } from "./catalog";

/** The short name of a widget is the title of a small widget on a phone (31.2). */
export const SHORT_NAME_MAX = 14;

type Messages = {
  dashboard: { widgets: Record<string, { name?: string; shortName?: string; description?: string }> };
};

describe("the dashboard's widget catalog", () => {
  it("has every widget once, with a default size among its sizes", () => {
    expect(new Set(WIDGET_KEYS).size).toBe(WIDGET_KEYS.length);
    for (const meta of WIDGETS) {
      expect(meta.sizes as readonly string[], meta.key).toContain(meta.defaultSize);
      expect(meta.href.startsWith("/app"), meta.key).toBe(true);
    }
  });

  it("has a name, a short name of at most 14 characters and a description in both languages", () => {
    for (const [lang, messages] of [["cs", cs], ["en", en]] as const) {
      const items = (messages as unknown as Messages).dashboard.widgets;
      for (const key of WIDGET_KEYS) {
        const item = items[key];
        expect(item?.name, `${lang} ${key}`).toBeTruthy();
        expect(item?.description, `${lang} ${key}`).toBeTruthy();
        expect(item?.shortName, `${lang} ${key}`).toBeTruthy();
        expect(item!.shortName!.length, `${lang} ${key} "${item!.shortName}"`).toBeLessThanOrEqual(
          SHORT_NAME_MAX,
        );
      }
    }
  });
});
