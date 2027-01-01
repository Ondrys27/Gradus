/**
 * The short introduction of a company just added (38.1), without imports:
 * the app's frame reads it on every start, the dialogs load only when needed.
 */

/** sessionStorage: the company just added, whose short introduction shows once after the reload. */
export const SPACE_INTRO_KEY = "gradus.space.intro";

export function takeSpaceIntro(
  storage: Pick<Storage, "getItem" | "removeItem"> | null,
  spaceId: string,
): boolean {
  if (!storage) return false;
  try {
    const wanted = storage.getItem(SPACE_INTRO_KEY);
    if (wanted === null) return false;
    storage.removeItem(SPACE_INTRO_KEY);
    return wanted === spaceId;
  } catch {
    return false;
  }
}
