/**
 * A busy owner's situation (anonymised) on 24. 11. 2026 at 9:12 in Prague,
 * for the scripts that price Grady's chat (scripts/ai-savings.ts,
 * scripts/ai-chat-replay.ts).
 */
import { timeWindow } from "@/features/grady/time-window";
import type { UserSituation } from "@/features/grady/situation";
import { DEFAULT_FORMAT_SETTINGS, zonedWallClockToInstant } from "@/lib/format";

export const settings = { ...DEFAULT_FORMAT_SETTINGS, timeZone: "Europe/Prague", currency: "CZK" };
export const now = zonedWallClockToInstant("2026-11-24", "09:12", "Europe/Prague");
const at = (time: string) => zonedWallClockToInstant("2026-11-24", time, "Europe/Prague");

/** A busy owner's situation (anonymised), like the chat's samples. */
export const situation: UserSituation = {
  today: "2026-11-24",
  now,
  window: timeWindow({ now, timeZone: "Europe/Prague", country: "CZ" }),
  todayStart: at("00:00"),
  milestones: [
    { title: "Prvních 10 klientů", done: 6, total: 9, targetDate: "2026-12-15" },
    { title: "Web a katalog", done: 2, total: 5, targetDate: null },
    { title: "Ceník a balíčky", done: 1, total: 4, targetDate: "2027-01-10" },
  ],
  milestonesTotal: 3,
  overdueTasks: [
    { title: "Poslat nabídku Kavárně U Mostu", dueDate: "2026-11-22" },
    { title: "Připravit ceník na rok 2027", dueDate: "2026-11-24" },
  ],
  overdueTotal: 2,
  stages: [
    { name: "Nový lead", open: 4, value: 86_000 },
    { name: "Schůzka", open: 2, value: 120_000 },
    { name: "Koncept nabídky", open: 1, value: 40_000 },
    { name: "Nabídka odeslána", open: 3, value: 210_000 },
  ],
  stalledDeals: 1,
  followUps: [
    { name: "Pekárna Zrno", dueAt: at("08:00") },
    { name: "Truhlářství Dvořák", dueAt: at("10:30") },
    { name: "Autoservis Král", dueAt: at("13:00") },
  ],
  followUpsTotal: 5,
  events: [
    { title: "Schůzka s Ateliérem Lípa", startsAt: at("14:00"), allDay: false },
    { title: "Focení produktů", startsAt: at("16:00"), allDay: false },
  ],
  prospectingSeconds: 1_800,
  finance: { income: 64_000, expense: 41_500 },
  overdueInvoices: [
    { number: "2026-0014", customer: "Kavárna U Mostu", total: 18_000, currency: "CZK", dueOn: "2026-11-12" },
  ],
  overdueInvoicesTotal: 1,
  overdueCrmTasks: [
    { title: "Zavolat paní Lípové", dueAt: at("09:00"), target: "Web Ateliér Lípa" },
  ],
  overdueCrmTasksTotal: 1,
  crmTasksDueToday: 2,
  pipelineHealth: null,
  cashPlan: null,
};

