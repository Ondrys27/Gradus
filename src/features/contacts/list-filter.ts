import { searchFilter } from "./contact-search";
import { combineGroups, listGroups, ownContactsFilter, type ListView } from "./list-view";

/** What a filter needs to become the database's: who asks, in which zone. */
export type ListFilterEnv = { userId: string; timeZone: string };

/**
 * The one `or` value that holds the search, "own contacts" and the view's
 * conditions together (every part must hold), or null. Pure: the screens and
 * the connector's list_contacts ask the database the same way (36.2).
 */
export function contactFilterValue(
  filter: { term: string; ownOf?: string | null; view?: ListView },
  env: ListFilterEnv,
  now: Date = new Date(),
): string | null {
  const groups: string[] = [];
  const search = searchFilter(filter.term);
  if (search) groups.push(search);
  if (typeof filter.ownOf === "string") groups.push(ownContactsFilter(filter.ownOf));
  if (filter.view) {
    groups.push(...listGroups(filter.view, { userId: env.userId, timeZone: env.timeZone, now }));
  }
  return combineGroups(groups);
}
