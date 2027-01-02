import { AI_CLIENT_KEYS, type AiClientKey } from "../client-keys";
import { chatgpt } from "./chatgpt";
import { claude } from "./claude";
import { cursor } from "./cursor";
import { mistral } from "./mistral";
import { other } from "./other";
import type { ClientGuide } from "./types";

/** Every service with a guide, by its tile; the order of the tiles is `AI_CLIENT_KEYS`. */
const GUIDES: Record<AiClientKey, ClientGuide> = { claude, chatgpt, mistral, cursor };

export const AI_CLIENTS: readonly ClientGuide[] = AI_CLIENT_KEYS.map((key) => GUIDES[key]);

/** The guide of a tile; "other" gets the general one. */
export function clientGuide(key: AiClientKey | "other"): ClientGuide {
  return key === "other" ? other : GUIDES[key];
}

export { CLAUDE_CONNECTORS_URL } from "./claude";
export type { ClientGuide, ConnectPlatform, GuideStep, PlatformGuide, StepPicture } from "./types";
