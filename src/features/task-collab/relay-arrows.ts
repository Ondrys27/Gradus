"use client";

import { track } from "@/lib/analytics/client";
import { createViewPreference } from "@/lib/view-preference";

/**
 * Whether the task map draws the relays between tasks as thin arrows (34.2).
 * On by default, a per-device choice like the map itself.
 */
const useArrowsPreference = createViewPreference<"on" | "off">(
  "gradus.milestones.relayArrows",
  ["on", "off"],
  "on",
);

export function useRelayArrows(): [boolean, (on: boolean) => void] {
  const [value, set] = useArrowsPreference();
  return [
    value === "on",
    (on: boolean) => {
      track("task_relay_arrows_toggled", { on });
      set(on ? "on" : "off");
    },
  ];
}
