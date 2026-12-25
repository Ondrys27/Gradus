import type { GameMode } from "@/features/game/types";

/** Every step there is; which ones show depends on the chosen mode. */
export type OnboardingStep =
  | "welcome"
  | "username"
  | "claude"
  | "mode"
  | "industry"
  | "path"
  | "region"
  | "milestone"
  | "contact";

/**
 * The steps shown as dots, in order. The username the database already
 * picked comes right after the welcome (34.4), then connecting Claude (36.9:
 * the strongest thing the app does, offered before anything else and easy
 * to pass). Playing the game picks a path (its
 * milestones replace the hand-made first milestone); just using the app
 * starts with one milestone of its own. Before a choice the game is assumed.
 */
export function onboardingSteps(mode: GameMode | null): OnboardingStep[] {
  return mode === "tool"
    ? ["welcome", "username", "claude", "mode", "industry", "region", "milestone", "contact"]
    : ["welcome", "username", "claude", "mode", "industry", "path", "region", "contact"];
}
