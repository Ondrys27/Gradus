import "server-only";
import { eachSpace, loadSpaceEvents, loadSpaceTasks } from "@/features/account/all-spaces/data";
import { spaceName, toSpaces } from "@/features/account/spaces";
import { addDaysIso, dayRangeToInstants } from "@/features/calendar/calendar-logic";
import { todayIsoDate, type FormatSettings } from "@/lib/format";
import type { Db } from "@/lib/ops";
import { ALL_SPACES_EVENT_DAYS, ALL_SPACES_MAX, describeAllSpaces } from "../all-spaces-context";

/**
 * The `<all_companies>` block for the chat in "All companies" (36.6): every
 * company of the account read with the user's own client, one company at a
 * time with that company as the space header (data.ts), so RLS decides what
 * each one shows. Null when the account is in only one company (the view
 * does not exist then).
 */
export async function loadAllSpacesContext(
  db: Db,
  userId: string,
  settings: FormatSettings,
  now: Date,
): Promise<string | null> {
  const { data, error } = await db.rpc("my_spaces");
  if (error) throw error;
  const spaces = toSpaces(data);
  if (spaces.length < 2) return null;
  const described = spaces.slice(0, ALL_SPACES_MAX);
  const today = todayIsoDate(settings, now);
  const { from, to } = dayRangeToInstants(
    today,
    addDaysIso(today, ALL_SPACES_EVENT_DAYS - 1),
    settings.timeZone,
  );
  const [tasks, events] = await Promise.all([
    eachSpace(described, (space) => loadSpaceTasks(db, space, userId)),
    eachSpace(described, (space) => loadSpaceEvents(db, space, from, to)),
  ]);
  const failed = new Set([...tasks.failed, ...events.failed]);
  return describeAllSpaces({
    companies: spaces.map((space) => ({
      id: space.spaceId,
      name: spaceName(space) ?? (space.role === "owner" ? "Own company (no name yet)" : "Company without a name"),
      role: space.role,
      failed: failed.has(space.spaceId),
    })),
    tasks: tasks.rows,
    events: events.rows,
    now,
    settings,
  });
}
