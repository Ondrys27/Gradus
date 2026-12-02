import { describe, expect, it } from "vitest";
import {
  contactQueryAt,
  contactsIn,
  continueBullet,
  decodeEntry,
  encodeEntry,
  mentionsIn,
  parseEntry,
  parseInline,
  plainEntry,
  safeHref,
  visualLines,
} from "./entry-text";

const JANA = "11111111-1111-4111-8111-111111111111";
const PETR = "22222222-2222-4222-8222-222222222222";
const NOVAK = "33333333-3333-4333-8333-333333333333";

describe("tokens of colleagues and contacts", () => {
  it("stores a picked @colleague and #contact as tokens, longer names first", () => {
    const text = "Volal jsem s #Novák s.r.o., @Jana Nová to pošle, @Jana ne";
    const stored = encodeEntry(
      text,
      [
        { member: JANA, label: "Jana Nová" },
        { member: PETR, label: "Jana" },
      ],
      [{ contact: NOVAK, label: "Novák s.r.o." }],
    );
    expect(stored).toBe(`Volal jsem s <#${NOVAK}>, <@${JANA}> to pošle, <@${PETR}> ne`);
    expect(mentionsIn(stored)).toEqual([JANA, PETR]);
    expect(contactsIn(stored)).toEqual([NOVAK]);
  });

  it("leaves a typed @word without a pick alone and trims the text", () => {
    expect(encodeEntry("  e-mail na info@firma.cz  ", [{ member: JANA, label: "Jana" }], [])).toBe(
      "e-mail na info@firma.cz",
    );
  });

  it("brings stored tokens back into the field with today's names", () => {
    const decoded = decodeEntry(
      `Ozvi se <#${NOVAK}>, <@${JANA}>`,
      () => "Jana Nová",
      () => "Novák",
    );
    expect(decoded.text).toBe("Ozvi se #Novák, @Jana Nová");
    expect(decoded.mentions).toEqual([{ member: JANA, label: "Jana Nová" }]);
    expect(decoded.contacts).toEqual([{ contact: NOVAK, label: "Novák" }]);
    expect(
      plainEntry(
        `<@${JANA}> a <#${NOVAK}>`,
        () => "Jana",
        () => "Novák",
      ),
    ).toBe("@Jana a #Novák");
  });

  it("knows the #… being typed for the contact suggestions", () => {
    expect(contactQueryAt("Mluvil jsem s #Nov", 18)).toEqual({ start: 14, query: "Nov" });
    expect(contactQueryAt("cena#5", 6)).toBeNull();
  });
});

describe("formatting by Markdown shortcuts", () => {
  it("cuts a line into text, bold, links, mentions and contacts", () => {
    expect(
      parseInline(`**Sleva** 10 % pro <#${NOVAK}>, viz [nabídka](https://x.cz/n) a https://y.cz.`),
    ).toEqual([
      { type: "bold", text: "Sleva" },
      { type: "text", text: " 10 % pro " },
      { type: "contact", contactId: NOVAK },
      { type: "text", text: ", viz " },
      { type: "link", text: "nabídka", href: "https://x.cz/n" },
      { type: "text", text: " a " },
      { type: "link", text: "https://y.cz", href: "https://y.cz/" },
      { type: "text", text: "." },
    ]);
  });

  it("never makes a link of a script or another scheme", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("mailto:jana@firma.cz")).toBe("mailto:jana@firma.cz");
    expect(parseInline("[klik](javascript:alert(1))")).toEqual([
      { type: "text", text: "[klik](javascript:alert(1))" },
    ]);
  });

  it("groups bullet lines and keeps the line breaks of a paragraph", () => {
    expect(parseEntry("Schůzka:\nšlo to dobře\n\n- cena\n* termín\n• lidi\nkonec")).toEqual([
      {
        type: "paragraph",
        lines: [[{ type: "text", text: "Schůzka:" }], [{ type: "text", text: "šlo to dobře" }]],
      },
      {
        type: "bullets",
        items: [
          [{ type: "text", text: "cena" }],
          [{ type: "text", text: "termín" }],
          [{ type: "text", text: "lidi" }],
        ],
      },
      { type: "paragraph", lines: [[{ type: "text", text: "konec" }]] },
    ]);
  });

  it("continues a bullet with Shift+Enter and ends the list on an empty one", () => {
    expect(continueBullet("- cena", 6)).toEqual({ text: "- cena\n- ", caret: 9 });
    expect(continueBullet("- cena\n- ", 9)).toEqual({ text: "- cena\n", caret: 7 });
    expect(continueBullet("obyčejný řádek", 14)).toBeNull();
  });

  it("counts lines as they wrap, to fold a long entry", () => {
    expect(visualLines("a\nb\nc")).toBe(3);
    expect(visualLines("x".repeat(170))).toBe(3);
  });
});
