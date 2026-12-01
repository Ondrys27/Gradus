import type { NavKey } from "@/components/layout/nav-items";
import type { GrantSection } from "../permissions-catalog";

/**
 * Which section of the rights a page of the menu belongs to (32.1), so a
 * worker on a page they do not have can ask for exactly that. Dashboard,
 * notes, tasks, messages and rewards are always theirs: nothing to ask for.
 */
export const NAV_GRANT_SECTION: Partial<Record<NavKey, RequestableSection>> = {
  milestones: "milestones",
  contacts: "contacts",
  pipeline: "pipeline",
  coldCalling: "cold_calling",
  calendar: "calendar",
  scheduler: "scheduler",
  finance: "finance",
  workers: "company",
};

/** The sections a request may name (account_notifications.section, section_access_request()). */
export const REQUESTABLE_SECTIONS = [
  "milestones",
  "contacts",
  "pipeline",
  "tasks",
  "cold_calling",
  "calendar",
  "scheduler",
  "finance",
  "invoices",
  "company",
] as const satisfies readonly GrantSection[];

export type RequestableSection = (typeof REQUESTABLE_SECTIONS)[number];

export function isRequestableSection(value: string | null | undefined): value is RequestableSection {
  return (REQUESTABLE_SECTIONS as readonly string[]).includes(value ?? "");
}

/** Where a granted section opens for the worker. */
export const SECTION_PATH: Record<RequestableSection, string> = {
  milestones: "/app/milniky",
  contacts: "/app/kontakty",
  pipeline: "/app/pipeline",
  tasks: "/app/ukoly-crm",
  cold_calling: "/app/cold-calling",
  calendar: "/app/kalendar",
  scheduler: "/app/planovac",
  finance: "/app/finance",
  invoices: "/app/finance?tab=invoices",
  company: "/app/firma",
};
