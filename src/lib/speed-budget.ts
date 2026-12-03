/**
 * The speed budget of the app (35.1), the same as in CLAUDE.md → Rozhraní →
 * Rychlost. `bun run e2e:rychlost` (tests/e2e/91-speed.spec.ts) holds the app
 * to it with a margin; docs/rychlost has the measurements before and after.
 */
export const SPEED_BUDGET = {
  /** A menu click until the new section starts drawing (its skeleton or its content). */
  navFirstChangeMs: 100,
  /** A menu click until the section's content is on screen, on an ordinary connection. */
  navContentMs: 400,
  /** Opening the app (a cold start) until the dashboard's content is on screen. */
  appStartMs: 1500,
} as const;

/**
 * The test's margin over the budget. Against a production build
 * (E2E_BUILD=1) the budget × 2: that is the real check. The dev server
 * bundles unminified code, compiles on demand and, in the full run, serves
 * another test at the same time, so there only a gross slowdown (× 10, a
 * section that waits on the server again, a start that loads everything)
 * fails; a margin keeps the test from failing on a busy moment of the
 * machine, not on a slow app.
 */
export function speedLimit(budgetMs: number, against: "build" | "dev"): number {
  return budgetMs * (against === "build" ? 2 : 10);
}
