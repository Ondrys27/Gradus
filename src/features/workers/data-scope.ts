import {
  GRANT_SECTIONS,
  SCOPE_ACTION,
  actionKind,
  actionsOf,
  grantAllows,
  seesSection,
  templateGrants,
  sameGrants,
  PERMISSION_TEMPLATES,
  type GrantSection,
  type PermissionGrants,
  type PermissionTemplate,
} from "./permissions-catalog";

/**
 * Which records a worker sees (32.1), next to what they may do with them.
 * Mirrors worker_data_scopes and the restrictive policies of
 * supabase/migrations/20261221090000_worker_access_scopes.sql: the database
 * decides, this file shapes the Rights editor, its summary and the worker's
 * own screens (which tables and stages to draw).
 *
 * A section has three states, never "on with nothing in it":
 * - off: the worker does not see it
 * - all: every right of the catalog and no narrower scope (one click)
 * - selected: some right switched off, or only some tables / stages
 */

export type DataScope = {
  /** Contact tables they see (Contacts and Cold Calling share them); null = all. */
  contactTables: string[] | null;
  /** Tables they may move a contact into; null = anywhere. */
  moveTables: string[] | null;
  /** Pipeline stages whose deals they see; null = all. */
  stages: string[] | null;
  /**
   * "Which contacts they see" (36.1): false = all their tables allow (the
   * default, as before 36.1); true = only their own (owned, given to them,
   * or on a deal they are on), and deals with someone else's contact only
   * when they are on them.
   */
  ownContacts: boolean;
};

export const FULL_SCOPE: DataScope = {
  contactTables: null,
  moveTables: null,
  stages: null,
  ownContacts: false,
};

/** The rights and the scope of one worker, edited together. */
export type AccessValue = { grants: PermissionGrants; scope: DataScope };

export type ScopeRow = {
  contact_tables: string[] | null;
  move_tables: string[] | null;
  pipeline_stages: string[] | null;
  /** Missing before the migration of 36.1: all contacts, as before. */
  contacts_own?: boolean;
};

/** At most this many ids in one list (worker_data_scopes_sizes). */
export const SCOPE_LIST_LIMIT = 100;

function ids(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(
    0,
    SCOPE_LIST_LIMIT,
  );
}

export function scopeFromRow(row: Partial<ScopeRow> | null | undefined): DataScope {
  if (!row) return FULL_SCOPE;
  return {
    contactTables: ids(row.contact_tables),
    moveTables: ids(row.move_tables),
    stages: ids(row.pipeline_stages),
    ownContacts: row.contacts_own === true,
  };
}

export function scopeToRow(scope: DataScope): ScopeRow {
  return {
    contact_tables: scope.contactTables,
    move_tables: scope.moveTables,
    pipeline_stages: scope.stages,
    contacts_own: scope.ownContacts,
  };
}

export function isFullScope(scope: DataScope): boolean {
  return (
    scope.contactTables === null &&
    scope.moveTables === null &&
    scope.stages === null &&
    !scope.ownContacts
  );
}

function sameList(a: string[] | null, b: string[] | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

export function sameScope(a: DataScope, b: DataScope): boolean {
  return (
    sameList(a.contactTables, b.contactTables) &&
    sameList(a.moveTables, b.moveTables) &&
    sameList(a.stages, b.stages) &&
    a.ownContacts === b.ownContacts
  );
}

/** The parts of the scope that belong to a section of the Rights editor. */
export const SECTION_SCOPE: Partial<Record<GrantSection, readonly (keyof DataScope)[]>> = {
  contacts: ["contactTables", "moveTables", "ownContacts"],
  cold_calling: ["contactTables", "moveTables", "ownContacts"],
  pipeline: ["stages"],
};

/** A part of the scope narrower than everything. */
function narrowed(scope: DataScope, key: keyof DataScope): boolean {
  return key === "ownContacts" ? scope.ownContacts : scope[key] !== null;
}

/** The section sees fewer records than all of them. */
export function sectionNarrowed(scope: DataScope, section: GrantSection): boolean {
  return (SECTION_SCOPE[section] ?? []).some((key) => narrowed(scope, key));
}

function clearSectionScope(scope: DataScope, section: GrantSection): DataScope {
  const keys = SECTION_SCOPE[section] ?? [];
  if (!keys.length) return scope;
  const next = { ...scope };
  for (const key of keys) {
    if (key === "ownContacts") next.ownContacts = false;
    else next[key] = null;
  }
  return next;
}

// ---------------------------------------------------------------------------
// The three states of a section
// ---------------------------------------------------------------------------

export type SectionMode = "off" | "all" | "selected";

/** Every right of the section besides seeing it. */
export function extraActions(section: GrantSection): string[] {
  return (actionsOf(section) as string[]).filter((action) => action !== "view");
}

export function sectionMode(value: AccessValue, section: GrantSection): SectionMode {
  if (!seesSection(value.grants, section)) return "off";
  const everything = extraActions(section).every((action) => grantAllows(value.grants, section, action));
  return everything && !sectionNarrowed(value.scope, section) ? "all" : "selected";
}

/** How many of the section's rights (besides seeing it) are on: "3 of 5". */
export function grantedCount(grants: PermissionGrants, section: GrantSection) {
  const extra = extraActions(section);
  return {
    granted: extra.filter((action) => grantAllows(grants, section, action)).length,
    total: extra.length,
  };
}

/**
 * Off clears the section; all grants every right of it and drops a narrower
 * scope (Contacts and Cold Calling share their tables, so "all" of either
 * shows every table). Switching a section on is always "all": the state "on
 * with nothing in it" cannot be made here.
 */
export function setSectionMode(
  value: AccessValue,
  section: GrantSection,
  mode: Exclude<SectionMode, "selected">,
): AccessValue {
  const grants: Record<string, readonly string[]> = { ...value.grants };
  if (mode === "off") {
    delete grants[section];
    return { grants: grants as PermissionGrants, scope: value.scope };
  }
  grants[section] = actionsOf(section);
  return { grants: grants as PermissionGrants, scope: clearSectionScope(value.scope, section) };
}

/** "Everything": the whole app (what is only the owner's is never in the catalog). */
export function everythingAccess(): AccessValue {
  return { grants: templateGrants("all"), scope: FULL_SCOPE };
}

// ---------------------------------------------------------------------------
// Templates with a scope
// ---------------------------------------------------------------------------

type TableRef = { id: string; system_key: string | null };

/** A cold caller sees the tables of calling, by their keys in every company; moves anywhere. */
export const TEMPLATE_TABLE_KEYS: Partial<Record<PermissionTemplate, readonly string[]>> = {
  coldCaller: ["unreached", "no_answer", "follow_up"],
};

function templateScope(template: PermissionTemplate, tables: readonly TableRef[]): DataScope {
  const keys = TEMPLATE_TABLE_KEYS[template];
  if (!keys) return FULL_SCOPE;
  const found = tables.filter((table) => table.system_key && keys.includes(table.system_key));
  // A company without those tables (renamed keys are kept, deleted ones are not) sees all.
  if (!found.length) return FULL_SCOPE;
  return { ...FULL_SCOPE, contactTables: found.map((table) => table.id) };
}

export function templateAccess(template: PermissionTemplate, tables: readonly TableRef[]): AccessValue {
  return { grants: templateGrants(template), scope: templateScope(template, tables) };
}

/** The template the rights and scope match exactly, else null (custom). */
export function templateOfAccess(
  value: AccessValue,
  tables: readonly TableRef[],
): PermissionTemplate | null {
  return (
    PERMISSION_TEMPLATES.find((template) => {
      const expected = templateAccess(template, tables);
      return sameGrants(expected.grants, value.grants) && sameScope(expected.scope, value.scope);
    }) ?? null
  );
}

// ---------------------------------------------------------------------------
// What the worker's screens draw
// ---------------------------------------------------------------------------

/** The tables shown as tabs: those seen (every table when the scope is full). */
export function visibleTables<T extends { id: string }>(tables: readonly T[], scope: DataScope): T[] {
  if (scope.contactTables === null) return [...tables];
  const seen = new Set(scope.contactTables);
  return tables.filter((table) => seen.has(table.id));
}

/** The tables a contact may be moved into. */
export function moveTargets<T extends { id: string }>(tables: readonly T[], scope: DataScope): T[] {
  if (scope.moveTables === null) return [...tables];
  const allowed = new Set(scope.moveTables);
  return tables.filter((table) => allowed.has(table.id));
}

/** After a move into a table they do not see, the contact leaves their screen. */
export function movedOutOfSight(tableId: string, scope: DataScope): boolean {
  return scope.contactTables !== null && !scope.contactTables.includes(tableId);
}

/** The pipeline columns drawn. */
export function visibleStages<T extends { id: string }>(stages: readonly T[], scope: DataScope): T[] {
  if (scope.stages === null) return [...stages];
  const seen = new Set(scope.stages);
  return stages.filter((stage) => seen.has(stage.id));
}

/**
 * The deals a worker sees, as the database decides them (stages they see;
 * with "only their own", the ones they are on). Used by "View as", where the
 * owner's own account reads every deal and the screen narrows them itself.
 */
export function dealsInSight<
  T extends {
    stage_id: string;
    assignee_id: string | null;
    assignees?: readonly { assignee_id: string }[] | null;
  },
>(deals: readonly T[], scope: DataScope, ownOnly: boolean, userId: string | null): T[] {
  const stages = scope.stages === null ? null : new Set(scope.stages);
  return deals.filter((deal) => {
    if (stages && !stages.has(deal.stage_id)) return false;
    if (!ownOnly) return true;
    if (!userId) return false;
    return (
      deal.assignee_id === userId ||
      (deal.assignees ?? []).some((person) => person.assignee_id === userId)
    );
  });
}

// ---------------------------------------------------------------------------
// In plain words: "Honza will see: Milestones (all), Contacts (read only)…"
// ---------------------------------------------------------------------------

/** What is narrower than "all" in a section, each said with a few words. */
export type SectionPart =
  | "all"
  | "own"
  | "readOnly"
  | "someTables"
  | "ownContacts"
  | "someStages"
  | "some";

export type OverviewLine = { section: GrantSection; parts: SectionPart[] };

export type AccessOverview = { seen: OverviewLine[]; hidden: GrantSection[] };

function sectionParts(value: AccessValue, section: GrantSection): SectionPart[] {
  if (sectionMode(value, section) === "all") return ["all"];
  const { grants, scope } = value;
  const parts: SectionPart[] = [];
  const actions = actionsOf(section) as string[];
  if (actions.includes(SCOPE_ACTION) && !grantAllows(grants, section, SCOPE_ACTION)) parts.push("own");
  if ((section === "contacts" || section === "cold_calling") && scope.contactTables !== null) {
    parts.push("someTables");
  }
  if ((section === "contacts" || section === "cold_calling") && scope.ownContacts) {
    parts.push("ownContacts");
  }
  if (section === "pipeline" && scope.stages !== null) parts.push("someStages");
  const writes = actions.filter((action) => actionKind(section, action) === "write");
  if (writes.length && !writes.some((action) => grantAllows(grants, section, action))) {
    parts.push("readOnly");
  }
  if (!parts.length) parts.push("some");
  return parts;
}

/**
 * Section by section in the order of the menu. Connected apps say something
 * only when the person may connect one (the section itself is on by default
 * and means nothing on its own).
 */
export function accessOverview(value: AccessValue): AccessOverview {
  const seen: OverviewLine[] = [];
  const hidden: GrantSection[] = [];
  for (const section of GRANT_SECTIONS) {
    if (!seesSection(value.grants, section)) {
      if (section !== "integrations") hidden.push(section);
      continue;
    }
    if (section === "integrations" && !grantAllows(value.grants, section, "mcp")) continue;
    seen.push({ section, parts: sectionParts(value, section) });
  }
  return { seen, hidden };
}
