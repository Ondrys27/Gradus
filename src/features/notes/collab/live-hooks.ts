/**
 * What the rest of the app asks of the live notes open in this tab, without
 * loading the editor's collaboration (Yjs, ProseMirror) up front (35.1): the
 * registry plugs itself in when a live note is first opened; until then no
 * note is open, nobody types and there is nothing to read again.
 */
type LiveHooks = { typing: () => boolean; pull: (userId: string) => void };

let hooks: LiveHooks | null = null;

export function setLiveHooks(next: LiveHooks) {
  hooks = next;
}

/** Someone types in a live note (30.6: the theme transition waits for it). */
export function anyLiveTyping(): boolean {
  return hooks?.typing() ?? false;
}

/** The open notes read their stored state again (Grady wrote into one). */
export function pullLiveSessions(userId: string) {
  hooks?.pull(userId);
}
