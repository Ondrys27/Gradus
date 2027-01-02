import { Bricolage_Grotesque, Caveat } from "next/font/google";

/*
 * The website's own faces, downloaded at build time and served from our
 * domain (next/font). Bricolage Grotesque carries the headlines: a grotesk
 * with some character, tight at display sizes thanks to its optical size
 * axis, and with Czech diacritics. Caveat is the handwriting of the notes
 * drawn onto the screenshots. Body text stays in Inter, like the app.
 */
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"],
  display: "swap",
});
const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

/** For `<html>`: the website and the sign-in pages. */
export const WEB_FONT_VARIABLES = `${bricolage.variable} ${caveat.variable}`;
