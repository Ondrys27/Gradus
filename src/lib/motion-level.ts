/**
 * The level of motion (35.2) as plain data, for the server and the browser
 * alike: the three levels, what an account's settings mean, what the OS and
 * the showcase do to it, and the two cookies the first paint reads. The live
 * store of the browser is motion-preference.ts.
 */
export type MotionLevel = "full" | "reduced" | "off";

export const MOTION_LEVELS: readonly MotionLevel[] = ["full", "reduced", "off"];

/** The chosen level, so the server paints the first HTML (`data-motion`) right. */
export const MOTION_COOKIE = "gradus_motion";
/** Set while the app is open; absent after 30 minutes away, so the start plays again. */
export const START_COOKIE = "gradus_started";

export function isMotionLevel(value: unknown): value is MotionLevel {
  return typeof value === "string" && (MOTION_LEVELS as readonly string[]).includes(value);
}

/**
 * The level an account's settings mean. Before the choice existed, the switch
 * "Animations" off meant "fades only": an account that still has the default
 * `full` with that switch off keeps what it chose.
 */
export function settingsMotionLevel(settings: {
  motion_level?: string | null;
  animations_enabled?: boolean | null;
}): MotionLevel {
  const stored = isMotionLevel(settings.motion_level) ? settings.motion_level : "full";
  if (stored === "full" && settings.animations_enabled === false) return "reduced";
  return stored;
}

/** What `level` means together with the OS and the showcase. */
export function effectiveMotionLevel(
  level: MotionLevel,
  context: { osReduced: boolean; showcase: boolean },
): MotionLevel {
  if (context.showcase) return "full";
  if (level === "full" && context.osReduced) return "reduced";
  return level;
}

/**
 * The level the server paints with: the cookie the browser wrote when the
 * choice was made (this device knows it before the database does), else
 * the account's settings.
 */
export function serverMotionLevel(
  cookie: string | undefined,
  settings: { animations_enabled?: boolean | null } | null,
): MotionLevel {
  if (isMotionLevel(cookie)) return cookie;
  return settings ? settingsMotionLevel(settings) : "full";
}

/** Whether the start of the app plays on this request. */
export function shouldPlayStart(options: { started: boolean; level: MotionLevel }): boolean {
  return !options.started && options.level === "full";
}
