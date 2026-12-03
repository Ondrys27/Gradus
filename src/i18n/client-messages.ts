/**
 * The texts the app sends to the browser (35.1). Every page load carries the
 * client's messages inside its HTML, so the app leaves out the namespaces no
 * screen of the app reads: the administration, the website, the metrics and
 * the design system (about a third of all texts). Their own roots send them.
 * The server (getTranslations) always has everything.
 * client-messages.test.ts checks that no app code reads them in the browser.
 */
export const APP_OMITTED_NAMESPACES = ["admin", "marketing", "metrics", "designSystem"] as const;

export function withoutNamespaces<T extends Record<string, unknown>>(
  messages: T,
  omitted: readonly string[],
): Partial<T> {
  const left: Record<string, unknown> = { ...messages };
  for (const name of omitted) delete left[name];
  return left as Partial<T>;
}
