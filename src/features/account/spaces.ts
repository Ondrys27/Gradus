import { isActivePath, navItems, workerOnlyItems } from "@/components/layout/nav-items";
import { SETTINGS_PATH } from "@/features/settings/groups";
import { APP_HOME_PATH, SPACE_LINK_PATH } from "@/lib/routes";
import { isSpaceId } from "./space-cookie";

/**
 * One account, several companies (step 22.4). A space is an owner's account:
 * every account has its own and may work in the companies of others. The
 * space the person picked travels as the cookie `active_space`; every
 * request to the database carries it as the header `x-gradus-space`, and
 * current_workspace_id() takes it only when the account belongs there
 * (otherwise its default: the first company it works for, else its own).
 * Row level security goes by membership; the active space decides what the
 * app shows and where functions act.
 */

export {
  ACTIVE_SPACE_COOKIE,
  ACTIVE_SPACE_MAX_AGE,
  SPACE_HEADER,
  isSpaceId,
  readSpaceCookie,
  spaceHeaders,
} from "./space-cookie";

/** The longest company name (profiles_company_name_length). */
export const COMPANY_NAME_MAX = 80;

/** One space of the switcher (my_spaces()). */
export type SpaceMembership = {
  spaceId: string;
  role: "owner" | "worker";
  workerId: string | null;
  companyName: string | null;
  logoUrl: string | null;
  ownerName: string | null;
  /** In a company: the person's position there (workers.job_title), shown as the role in the switcher. */
  jobTitle?: string | null;
};

type MySpacesRow = {
  space_id: string;
  role: string;
  worker_id: string | null;
  company_name: string | null;
  logo_url: string | null;
  owner_name: string | null;
};

export function toSpaces(rows: readonly MySpacesRow[] | null | undefined): SpaceMembership[] {
  return (rows ?? []).flatMap((row) =>
    isSpaceId(row.space_id) && (row.role === "owner" || row.role === "worker")
      ? [
          {
            spaceId: row.space_id,
            role: row.role,
            workerId: row.worker_id,
            companyName: row.company_name?.trim() || null,
            logoUrl: row.logo_url || null,
            ownerName: row.owner_name?.trim() || null,
          },
        ]
      : [],
  );
}

/**
 * Where to land after switching: the same section (its first page, without
 * ids or filters, which belonged to the other company), or the dashboard.
 * Whether the section is open in the new space the section guard decides,
 * which sends the person to the dashboard when it is not.
 */
export function pathAfterSwitch(pathname: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (isActivePath(path, SETTINGS_PATH)) return SETTINGS_PATH;
  const section = [...navItems, ...workerOnlyItems]
    .filter((item) => item.href !== APP_HOME_PATH)
    .find((item) => isActivePath(path, item.href));
  return section?.href ?? APP_HOME_PATH;
}

/** The address that opens the app in this company (404 for a company the account is not in). */
export function spaceLinkPath(space: string): string {
  return `${SPACE_LINK_PATH}/${space}`;
}

/** The name the switcher shows for a company: its name, else its owner's. */
export function spaceName(space: SpaceMembership): string | null {
  return space.companyName ?? space.ownerName;
}

/**
 * The person's position in each company (their own worker records), added to
 * the switcher's rows by worker id. The own space has none.
 */
export function withJobTitles(
  spaces: readonly SpaceMembership[],
  workers: readonly { id: string; job_title: string | null }[] | null | undefined,
): SpaceMembership[] {
  const titles = new Map((workers ?? []).map((row) => [row.id, row.job_title?.trim() || null]));
  return spaces.map((space) =>
    space.role === "worker" && space.workerId
      ? { ...space, jobTitle: titles.get(space.workerId) ?? null }
      : space,
  );
}

/** The switcher's two lists (36.5): the account's own companies, then those it works for. */
export function groupSpaces(spaces: readonly SpaceMembership[]): {
  own: SpaceMembership[];
  foreign: SpaceMembership[];
} {
  return {
    own: spaces.filter((space) => space.role === "owner"),
    foreign: spaces.filter((space) => space.role === "worker"),
  };
}

/**
 * A company's colour, the one of the stripe along the top bar (SpaceStripe):
 * teal in somebody else's company, violet in one's own.
 */
export function spaceTone(space: Pick<SpaceMembership, "role"> | null): "violet" | "teal" {
  return space?.role === "worker" ? "teal" : "violet";
}

/**
 * An own company has no name yet: for the account's own space the name the
 * profile has (live, so a company named a moment ago counts) or the name on
 * its invoices, as my_spaces() reads it; for an added company (38.1) its own
 * name. Companies of others are never "to name" here.
 */
export function needsName(
  space: SpaceMembership | null,
  profileCompanyName: string | null | undefined,
  /** The account's own space: only its name lives in the profile (an added company has its own, 38.1). */
  personalId?: string,
): boolean {
  if (!space || space.role !== "owner") return false;
  if (personalId !== undefined && space.spaceId !== personalId) return !space.companyName;
  return !profileCompanyName?.trim() && !space.companyName;
}

/** A company the account added (38.1): owned, but not its own original space. */
export function isAddedCompany(space: SpaceMembership | null, personalId: string): boolean {
  return Boolean(space && space.role === "owner" && space.spaceId !== personalId);
}

/** Cmd/Ctrl+Shift+F ("F" as in firm) opens the company switcher. */
export function isSpaceSwitcherShortcut(
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "code" | "key">,
): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    event.shiftKey &&
    !event.altKey &&
    (event.code === "KeyF" || event.key.toLowerCase() === "f")
  );
}

/**
 * After switching into an own company without a name the app offers to name
 * it (36.5). The switch reloads the page, so the wish travels in this tab's
 * session storage and is taken once, only in the space it was made for.
 */
export const NAME_OFFER_KEY = "gradus.space.nameOffer";

export function takeNameOffer(storage: Pick<Storage, "getItem" | "removeItem"> | null, spaceId: string): boolean {
  if (!storage) return false;
  let wanted: string | null = null;
  try {
    wanted = storage.getItem(NAME_OFFER_KEY);
    if (wanted !== null) storage.removeItem(NAME_OFFER_KEY);
  } catch {
    return false;
  }
  return wanted === spaceId;
}
