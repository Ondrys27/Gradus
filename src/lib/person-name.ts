/**
 * The name to show for a person (37.4): the display name, else their
 * @username, else the name of their company, else null (the caller then says
 * the neutral word, "Someone"). One place so every screen and e-mail agrees.
 */
export type PersonNameParts = {
  displayName?: string | null;
  username?: string | null;
  companyName?: string | null;
};

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** "@jana" for a username, tolerating one that already has the @. */
export function usernameLabel(username: string | null | undefined): string | null {
  const text = clean(username)?.replace(/^@+/, "");
  return text ? `@${text}` : null;
}

export function personName(parts: PersonNameParts): string | null {
  return clean(parts.displayName) ?? usernameLabel(parts.username) ?? clean(parts.companyName);
}

/** A person's own name only (no company), for "who invites": display name, else @username. */
export function personOnly(parts: Pick<PersonNameParts, "displayName" | "username">): string | null {
  return clean(parts.displayName) ?? usernameLabel(parts.username);
}

/** "Novák s.r.o. · Václav Novák", or whichever of the two is known; null for neither. */
export function inviterName(invite: { companyName: string | null; ownerName: string | null }): string | null {
  const parts = [invite.companyName, invite.ownerName].filter((part): part is string => Boolean(part));
  return [...new Set(parts)].join(" · ") || null;
}
