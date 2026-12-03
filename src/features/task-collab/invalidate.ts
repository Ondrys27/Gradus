import type { QueryClient } from "@tanstack/react-query";

/**
 * A task's status changed: the relays it holds open or closed (the lock
 * "waits for: …" on the next task, the relay panel, the unblocked list) are
 * read again. Without it the lock stays up to two minutes after the tick.
 */
export function invalidateTaskRelays(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["task-collab", "badges"] });
  void queryClient.invalidateQueries({ queryKey: ["task-collab", "relays"] });
  void queryClient.invalidateQueries({ queryKey: ["task-collab", "unblocked"] });
}
