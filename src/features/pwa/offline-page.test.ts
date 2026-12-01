import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { LOCALE_STORAGE_KEY, offlinePageHtml } from "./offline-page";

describe("the offline page", () => {
  const html = offlinePageHtml({ cs: cs.pwa.offline, en: en.pwa.offline });

  it("carries the texts of every language and a way to try again", () => {
    expect(html).toContain(cs.pwa.offline.title);
    expect(html).toContain(en.pwa.offline.retry);
    expect(html).toContain('id="retry"');
    expect(html).toContain("location.reload()");
    expect(html).toContain(LOCALE_STORAGE_KEY);
  });

  it("needs nothing from the network: no stylesheet, script file or image", () => {
    expect(html).not.toMatch(/<link\b/);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<img\b/);
  });

  it("cannot be broken out of by a text", () => {
    const evil = offlinePageHtml({ en: { title: "</script><b>", text: "<i>", retry: "x" } });
    expect(evil).not.toContain("</script><b>");
    expect(evil).toContain("&lt;/script&gt;&lt;b&gt;");
  });
});
