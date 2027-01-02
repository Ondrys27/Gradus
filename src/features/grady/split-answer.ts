/** Most bubbles one answer is cut into; the rest stays in the last one. */
export const MAX_ANSWER_BUBBLES = 3;

/**
 * Cuts a long answer into bubbles at blank lines, like a person sending a few
 * messages. An answer with a code block stays whole, so the block is not torn.
 */
export function splitAnswer(text: string, max = MAX_ANSWER_BUBBLES): string[] {
  const whole = text.trim();
  if (!whole || whole.includes("```")) return [text];
  const parts = whole.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= max) return parts;
  return [...parts.slice(0, max - 1), parts.slice(max - 1).join("\n\n")];
}
