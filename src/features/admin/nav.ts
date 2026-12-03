import { ADMIN_PATH } from "./access";
import { adminCan, type AdminActor } from "./roles";

/**
 * The five groups of the administration, in menu order. The overview stands
 * alone; the others gather the sections by the question they answer: who
 * the people are, how the product is used, whether running it is fine, and
 * who may be here.
 */
export const ADMIN_GROUPS = ["overview", "people", "product", "operations", "settings"] as const;
export type AdminGroupKey = (typeof ADMIN_GROUPS)[number];

/** The sections of the administration in menu order, each in its group. */
/** Modely AI (step 32.4). */
export const MODELS_PATH = `${ADMIN_PATH}/modely`;
/** Security of the administration: trusted devices (step 32.4). */
export const SECURITY_PATH = `${ADMIN_PATH}/zabezpeceni`;

export const ADMIN_SECTIONS = [
  { key: "overview", group: "overview", href: ADMIN_PATH, ready: true },
  { key: "growth", group: "people", href: `${ADMIN_PATH}/rust`, ready: true },
  // Where people come from: sources, tracked links, the waitlist (step 34.3).
  { key: "marketing", group: "people", href: `${ADMIN_PATH}/marketing`, ready: true },
  { key: "activation", group: "people", href: `${ADMIN_PATH}/aktivace`, ready: true },
  { key: "retention", group: "people", href: `${ADMIN_PATH}/retence`, ready: true },
  { key: "users", group: "people", href: `${ADMIN_PATH}/uzivatele`, ready: true },
  { key: "feedback", group: "people", href: `${ADMIN_PATH}/zpetna-vazba`, ready: true },
  { key: "features", group: "product", href: `${ADMIN_PATH}/funkce`, ready: true },
  { key: "game", group: "product", href: `${ADMIN_PATH}/hra`, ready: true },
  { key: "ai", group: "product", href: `${ADMIN_PATH}/ai`, ready: true },
  // The model of every AI job, before a tab of AI and Grady (step 32.4).
  { key: "models", group: "product", href: `${ADMIN_PATH}/modely`, ready: true },
  { key: "explorer", group: "product", href: `${ADMIN_PATH}/pruzkumnik`, ready: true },
  { key: "questions", group: "product", href: `${ADMIN_PATH}/otazky`, ready: true },
  { key: "costs", group: "operations", href: `${ADMIN_PATH}/naklady`, ready: true },
  { key: "health", group: "operations", href: `${ADMIN_PATH}/zdravi`, ready: true },
  // The error log; the e-mails about errors are its second tab (step 27.2).
  { key: "errors", group: "operations", href: `${ADMIN_PATH}/chyby`, ready: true },
  { key: "audit", group: "operations", href: `${ADMIN_PATH}/audit`, ready: true },
  { key: "plans", group: "settings", href: `${ADMIN_PATH}/tarify`, ready: true },
  { key: "promoCodes", group: "settings", href: `${ADMIN_PATH}/promo-kody`, ready: true },
  // The app playing itself for marketing videos (step 27.4).
  { key: "showcase", group: "settings", href: `${ADMIN_PATH}/ukazka`, ready: true },
  // The daily summary to each administrator (30.1).
  { key: "notifications", group: "settings", href: `${ADMIN_PATH}/upozorneni`, ready: true },
  // Who may connect Google and Apple calendars (step 28.10).
  { key: "integrations", group: "settings", href: `${ADMIN_PATH}/integrace`, ready: true },
  {
    key: "admins",
    group: "settings",
    href: `${ADMIN_PATH}/administratori`,
    ready: true,
    ownerOnly: true,
  },
  // Trusted devices of the sign-in (step 32.4): the owner's switch, everyone's own devices.
  { key: "security", group: "settings", href: `${ADMIN_PATH}/zabezpeceni`, ready: true },
  // What is where, from help-index.ts.
  { key: "help", group: "settings", href: `${ADMIN_PATH}/napoveda`, ready: true },
] as const;

export type AdminSectionKey = (typeof ADMIN_SECTIONS)[number]["key"];
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

/** The sections an actor sees: an admin of any level never sees the owner's (not even greyed out). */
export function sectionsFor(actor: AdminActor) {
  return ADMIN_SECTIONS.filter(
    (section) => !("ownerOnly" in section && section.ownerOnly) || adminCan(actor, "manageAdmins"),
  );
}

/** The groups an actor sees with their sections; a group with nothing to show is left out. */
export function groupsFor(actor: AdminActor): { key: AdminGroupKey; sections: AdminSection[] }[] {
  const sections = sectionsFor(actor);
  return ADMIN_GROUPS.map((key) => ({
    key,
    sections: sections.filter((section) => section.group === key),
  })).filter((group) => group.sections.length > 0);
}

/** Whether a section's link is the current page. */
export function isActiveSection(href: string, pathname: string): boolean {
  if (href === ADMIN_PATH) return pathname === ADMIN_PATH || pathname === `${ADMIN_PATH}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The group the current page belongs to, for the phone's bottom bar. */
export function activeGroup(pathname: string): AdminGroupKey | null {
  return ADMIN_SECTIONS.find((section) => isActiveSection(section.href, pathname))?.group ?? null;
}
