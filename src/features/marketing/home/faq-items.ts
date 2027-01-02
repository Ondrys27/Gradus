/**
 * The questions of "Než začneš.", in order; the texts are
 * `marketing.home.faq.items.<key>` in both languages. The list feeds the
 * page and the FAQ schema alike, so they never drift apart.
 */
export const FAQ_ITEMS = [
  "card",
  "price",
  "whoFor",
  "game",
  "mobile",
  "ai",
  "connect",
  "team",
  "data",
] as const;
export type FaqItem = (typeof FAQ_ITEMS)[number];
