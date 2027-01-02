import { z } from "zod";
import { FILE_KINDS } from "@/features/grady/files";
import { PROACTIVE_KINDS } from "@/features/grady/proactive";
import { PROACTIVE_REACTIONS } from "@/features/grady/protocol";
import { INDUSTRY_KEYS } from "@/features/onboarding/industries";
import { XP_REASONS } from "@/features/game/rules";
import { NOTE_TEMPLATE_KEYS } from "@/features/notes/templates";

/** The sections of the Rights editor (GRANT_SECTIONS of the permission catalog). */
export const RIGHTS_SECTIONS = [
  "milestones",
  "contacts",
  "pipeline",
  "price_lists",
  "tasks",
  "cold_calling",
  "calendar",
  "scheduler",
  "finance",
  "invoices",
  "company",
  "integrations",
] as const;
import { NOTE_KINDS } from "@/features/notes/mindmap/map-doc";
import { TUTORIAL_MODES } from "@/features/tutorial/types";
import { GUIDE_SECTIONS } from "@/features/tutorial/ui-map/types";
import { GUIDE_ACTIONS, GUIDE_KINDS } from "@/features/tutorial/guide/plan";
import { SCENARIO_IDS, SHOWCASE_SIZES } from "@/features/tutorial/showcase/params";
import { RELAY_KINDS, TASK_KINDS } from "@/features/task-collab/types";
import { LINK_KINDS } from "@/features/task-collab/links";
import { locales } from "@/i18n/locales";
import { EXPORT_FORMATS, IMPORT_MODES } from "@/features/milestones/map-io";
import { MINDMAP_FORMATS } from "@/lib/mindmap/formats";
import { INVOICE_STYLES } from "@/features/invoices/types";
import { CARRY_MODES } from "@/features/finance/plan/carry-over";
import { PLAN_VIEWS } from "@/features/finance/plan/sheet";
import { SIGNUP_SOURCES } from "@/features/auth/signup-mode";
import { BILLINGS, CANCEL_REASONS } from "@/features/subscription/state";
import { PROMO_BENEFITS, PROMO_SOURCES } from "@/features/promo/codes";
import { CHECKOUT_SOURCES, PORTAL_SOURCES } from "@/features/billing/stripe/sources";
import { LOCATION_KINDS } from "@/features/scheduler/types";
import { MEETING_LINK_SOURCES } from "@/features/scheduler/booking/meeting-link";
import {
  BOOKING_DIALOG_SOURCES,
  BOOKING_SOURCES,
  CALENDAR_PROVIDERS,
  EVENT_TYPE_TABS,
  LINK_SOURCES,
} from "@/features/scheduler/analytics";
import { HOST_MODES } from "@/features/scheduler/meeting-plan";
import { REWARD_TEMPLATES, RULES_PER_PLAN } from "@/features/workers/rewards/rules";
import { REWARD_EVENTS, REWARD_TYPES } from "@/features/workers/rewards/catalog";
import { WIDGET_KEYS } from "@/features/dashboard/widgets/catalog";
import { WIDGET_SIZES } from "@/features/widgets/grid";
import { MEETING_TARGETS } from "@/features/meeting-notes/logic";
import { MCP_LEVELS } from "@/features/mcp/levels";
import { TRASH_KINDS } from "@/features/trash/trash";
import { THEME_BASES } from "@/features/appearance/custom-tokens";
import { DETECTED_PLATFORMS } from "@/features/pwa/platform";
import { DAY_PERIODS, SCHEDULE_MODES } from "@/features/appearance/schedule";
import { Constants } from "@/types/database";
import { TRACKED_CHANNEL_KEYS } from "@/features/marketing/attribution/links";
import { AI_CHOICE_KEYS } from "@/features/mcp/connect/client-keys";
import { AI_CONNECT_REASONS } from "@/features/mcp/connect/request";
import { field, isSafeField, isScrubbedTextField } from "./fields";
import { APP_ROUTES, ANALYTICS_SECTIONS, type AnalyticsSection } from "./routes";

/**
 * Every event the app records, with the zod schema of its properties.
 * Properties are identifiers, enums, numbers and booleans only, built from
 * `field` — never names, e-mails, phones, company, deal or task names, or the
 * content of a message. The schemas are strict: an unknown property refuses
 * the whole event. Firsts (first contact, first deal…) are computed from these
 * events, never recorded separately.
 *
 * - `section`: the part of the app, for adoption and "active in 2 sections".
 * - `active`: a meaningful action (create, edit, move, send, finish). Signing
 *   in or viewing a page is not one; docs/metrics.md counts active users by it.
 * - `from`: who may record it. Browser events come through /api/t; server
 *   events only from track() on the server, so the browser can not fake them.
 */

type Origin = "client" | "server" | "both";
type Shape = Record<string, z.ZodType>;
type EventDef<S extends Shape = Shape> = {
  section: AnalyticsSection;
  active: boolean;
  from: Origin;
  props: S;
};

function event<S extends Shape>(
  section: AnalyticsSection,
  from: Origin,
  active: boolean,
  props: S,
): EventDef<S> {
  return { section, from, active, props };
}

const { id, oneOf, key, isoCode, count, number, ms, bool, optional, errorCode, hash } = field;

const MODES = ["game", "tool"] as const;
/** The guide sections of 30.8 and "none" (a page of no section). */
const GUIDE_SECTION_KEYS = ["none", ...GUIDE_SECTIONS] as const;
const ONBOARDING_STEPS = [
  "welcome",
  "username",
  "claude",
  "mode",
  "industry",
  "path",
  "region",
  "milestone",
  "contact",
] as const;
const TOUR_STEPS = [
  "dashboard",
  "milestones",
  "jarvis", // DB name kept from Jarvis (stored tour and tutorial step key)
  "level",
  "search",
  "settings",
  "finish",
  "workerDashboard",
  "workerTasks",
  "workerFinish",
] as const;
/** System tables by system_key; a table the user made is `custom`. */
const CONTACT_TABLE_KEYS = [
  "unreached",
  "no_answer",
  "failed",
  "meeting_scheduled",
  "interested",
  "email_sent",
  "follow_up",
  "clients",
  "custom",
  "none",
] as const;
/** The default reasons of the Unsuccessful table; one the user added is `custom`. */
const FAILURE_REASONS = [
  "has_solution",
  "not_interested",
  "no_budget",
  "not_target_group",
  "other",
  "custom",
] as const;
const DB_ENUMS = Constants.public.Enums;
const FIELD_TYPES = DB_ENUMS.contact_field_type;
const ACTIVITY_TYPES = DB_ENUMS.contact_activity_type;
const CALENDAR_KINDS = DB_ENUMS.calendar_event_kind;
const RECURRING_FREQUENCIES = DB_ENUMS.recurring_frequency;
const SETTINGS = [
  "locale",
  "currency",
  "country",
  "timezone",
  "date_format",
  "time_format",
  "number_format",
  "week_start",
  "theme",
  "animations",
  "motion",
  "sounds",
  "jarvis_proactive",
  "jarvis_frequency",
  "jarvis_quiet_hours",
  "reengage_months",
  "daily_call_goal",
  "cold_calling_deal_stage",
  "sidebar_collapsed",
  "menu",
  "chat_email",
  "chat_sound",
  "calendar_owner_busy",
  /** The own company named from the switcher (36.5); value offer | menu, never the name. */
  "company_name",
] as const;
const SHARE_LEVELS = ["busy", "read", "write"] as const;
const CRON_JOBS = [
  "call_time_stats",
  "recurring_payments",
  "jarvis_watch",
  "jarvis_briefing",
  "jarvis_batches",
  "analytics_retention",
  "metrics_daily",
  "notes_trash",
  "error_alerts",
  "chat_attachments",
  "exchange_rates",
  "calendar_subscriptions",
  "admin_digest",
  "contact_emails",
  "task_notifications",
] as const;
const FILE_ERRORS = [
  "fileType",
  "fileTooLarge",
  "fileUnreadable",
  "fileMissing",
  "fileLimit",
  "attachmentsOff",
] as const;
const PAID_PLANS = ["solo", "pro", "team"] as const;
const ADD_ONS = ["no_branding"] as const;

export const EVENTS = {
  // --- platform ------------------------------------------------------------
  page_viewed: event("platform", "client", false, {
    route: oneOf(APP_ROUTES),
    section: oneOf(ANALYTICS_SECTIONS),
    /** The first page of a load (with its load time) or a change inside the app. */
    initial: bool(),
    load_ms: optional(ms()),
  }),
  /** Once per load; `ref=email` in the address marks a return from an e-mail. */
  app_opened: event("platform", "client", false, { ref: oneOf(["direct", "email"]) }),
  client_error: event("platform", "client", false, {
    route: oneOf(APP_ROUTES),
    source: oneOf(["boundary", "onerror", "unhandledrejection"]),
    message: field.scrubbedText(),
    /** The code the error page shows (boundary errors), the key to its bug report. */
    code: optional(errorCode()),
  }),
  /** A server route or action: how long and how it ended (an error code, never a message). */
  server_call: event("platform", "server", false, {
    name: key(),
    kind: oneOf(["route", "action"]),
    status: optional(count(999)),
    ok: bool(),
    duration_ms: ms(),
    error_code: optional(key()),
  }),
  cron_run: event("platform", "server", false, {
    job: oneOf(CRON_JOBS),
    ok: bool(),
    duration_ms: ms(),
    processed: optional(count()),
    error_code: optional(key()),
  }),

  // --- account -------------------------------------------------------------
  account_registered: event("account", "server", false, {
    method: oneOf(["beta", "worker", "trial"]),
  }),
  /**
   * A registration finished (step 23.3): where it came from (the website, a
   * plan on the pricing cards, an invitation, a partner's code), the plan
   * picked on the website and the optional consent to news. Never the code.
   */
  signup_completed: event("account", "server", false, {
    from: oneOf(SIGNUP_SOURCES),
    method: oneOf(["beta", "worker", "trial"]),
    plan: optional(oneOf(PAID_PLANS)),
    billing: optional(oneOf(BILLINGS)),
    marketing_consent: bool(),
  }),
  signed_in: event("account", "server", false, {}),
  signed_out: event("account", "client", false, {}),
  /**
   * The person changed their @username (34.4): in the wizard or in Settings,
   * whether it was the name the database picked and whether they took one of
   * the suggestions. Never the name.
   */
  username_changed: event("account", "client", true, {
    from: oneOf(["onboarding", "settings"]),
    was_generated: bool(),
    suggestion: bool(),
  }),
  /** The active space changed (step 22.4): whose, never which (no ids). */
  /** Into a company or into "All companies" (36.6); `all_spaces` = a record opened from that view. */
  space_switched: event("account", "server", false, {
    from: oneOf(["own", "foreign", "all"]),
    to: oneOf(["own", "foreign", "all"]),
    spaces: count(50),
    via: oneOf(["switcher", "link", "all_spaces", "created"]),
  }),
  /**
   * An own company added (38.1) from the switcher, by Grady or a connected
   * app: its industry and language, whether its currency differs from the
   * person's, and how many own companies the account has now. Never the name.
   */
  space_created: event("account", "server", false, {
    via: oneOf(["switcher", "grady", "mcp"]),
    industry: oneOf([...INDUSTRY_KEYS, "none"]),
    locale: oneOf(["cs", "en"]),
    other_currency: bool(),
    owned: count(100),
  }),
  /** An own company renamed (38.1); never the name. */
  space_renamed: event("account", "server", false, {
    via: oneOf(["settings", "offer", "menu", "grady", "mcp"]),
    added: bool(),
  }),
  /** An added company archived (38.1): out of the switcher, read only, 30 days to bring back. */
  space_archived: event("account", "server", false, {}),
  /** An archived company brought back (38.1). */
  space_restored: event("account", "server", false, {}),
  /** A worker left a company on their own (22.5); the owner removing somebody is worker_removed. */
  space_left: event("account", "server", false, {}),
  waitlist_joined: event("account", "server", false, { locale: oneOf(["cs", "en"]) }),
  /** Settings → Privacy and data → Export my data: how many tables and rows went into the ZIP. */
  account_data_exported: event("account", "server", false, {
    tables: count(100),
    rows: count(),
  }),
  /** An account deleted itself; recorded without the user, with how many files left storage. */
  account_deleted: event("account", "server", false, { files: count() }),
  waitlist_confirmed: event("account", "server", false, {}),
  settings_changed: event("settings", "client", false, {
    setting: oneOf(SETTINGS),
    /** The chosen option (a code such as CZK, CZ, midnight, cs), never free text. */
    value: optional(key()),
    enabled: optional(bool()),
  }),
  // --- appearance through the day and custom themes (30.6) -----------------
  theme_schedule_saved: event("settings", "client", true, {
    enabled: bool(),
    mode: oneOf(SCHEDULE_MODES),
    /** Blocks over the whole week (one list counts once). */
    blocks: count(56),
    custom: bool(),
  }),
  theme_transition_played: event("settings", "client", false, {
    /** played = the full moment, skipped = clicked or Esc, silent = waited 5 minutes, changed without it. */
    outcome: oneOf(["played", "skipped", "silent"] as const),
    period: oneOf(DAY_PERIODS),
    /** Seconds it waited for typing, a dialog, the timer… */
    waited_s: count(300),
    reduced: bool(),
    preview: bool(),
    custom: bool(),
  }),
  custom_theme_saved: event("settings", "client", true, {
    action: oneOf(["created", "updated", "duplicated", "imported"] as const),
    base: oneOf(THEME_BASES),
    /** Made with "Generate from one colour". */
    generated: bool(),
    /** Contrast repairs clicked while editing. */
    fixes: count(50),
  }),
  custom_theme_deleted: event("settings", "client", true, {}),
  custom_theme_shared: event("settings", "client", true, { via: oneOf(["code", "link"] as const) }),

  // --- onboarding and the tour ----------------------------------------------
  onboarding_step_completed: event("onboarding", "client", false, {
    step: oneOf(ONBOARDING_STEPS),
    index: count(20),
    mode: optional(oneOf(MODES)),
  }),
  /**
   * Back in the wizard (its button or the browser's), from `step` to `to`.
   * A step finished again after going back is not another
   * `onboarding_step_completed`.
   */
  onboarding_step_back: event("onboarding", "client", false, {
    step: oneOf([...ONBOARDING_STEPS, "closing"] as const),
    to: oneOf(ONBOARDING_STEPS),
    via: oneOf(["button", "browser"]),
  }),
  /** `skipped_at`: the step where Skip ended it early. */
  onboarding_completed: event("onboarding", "client", false, {
    mode: oneOf(MODES),
    industry: optional(oneOf(INDUSTRY_KEYS)),
    path: optional(key()),
    skipped_at: optional(oneOf(ONBOARDING_STEPS)),
  }),
  /**
   * "Connect Gradus with Claude" (36.9): the step of the first-login wizard,
   * the one-time card on the dashboard and the status in Settings. `opened`
   * = Claude's connectors page opened from there, `later` = the step passed
   * without connecting, `connected` = a connection appeared while it was open.
   * `company` = the introduction of a company just added (38.1).
   */
  claude_connect_nudge: event("onboarding", "client", false, {
    where: oneOf(["onboarding", "dashboard", "settings", "company"]),
    action: oneOf(["shown", "opened", "later", "dismissed", "connected"]),
  }),
  /**
   * "Connect Gradus with your AI" (38.2): the window after sign-up, after a
   * new company, after an accepted invite, from the dashboard card and from
   * Settings. `shown` = the window opened (on which screen), `client` = a
   * tile chosen, `step` = a step of the guide viewed (`index`), `opened` =
   * the service's settings or install link opened, `connected` = a connection
   * appeared while it was open, `extended` = an existing connection let into
   * the company, `later` = "Not now", `none` = "I don't use an AI".
   */
  ai_connect: event("onboarding", "client", false, {
    reason: oneOf(AI_CONNECT_REASONS),
    action: oneOf(["shown", "client", "step", "opened", "connected", "extended", "later", "none"]),
    client: optional(oneOf(AI_CHOICE_KEYS)),
    platform: optional(oneOf(["web", "desktop", "mobile"])),
    index: optional(count(20)),
  }),
  tour_step_viewed: event("onboarding", "client", false, {
    step: oneOf(TOUR_STEPS),
    index: count(20),
    total: count(20),
    variant: oneOf(["owner", "worker"]),
    replay: bool(),
  }),
  tour_finished: event("onboarding", "client", false, {
    outcome: oneOf(["completed", "skipped"]),
    step: oneOf(TOUR_STEPS),
    index: count(20),
    total: count(20),
    variant: oneOf(["owner", "worker"]),
    replay: bool(),
  }),

  // The tutorial (20.4): the choice, every step shown, the end. For the funnel in Activation.
  tutorial_started: event("onboarding", "client", false, {
    mode: oneOf(TUTORIAL_MODES),
    replay: bool(),
    /** In a company the account works for (30.2): the tutorial of their rights. */
    worker: optional(bool()),
    /** How many sections the steps came from. */
    sections: optional(count(30)),
  }),
  /** Grady's offer of a short look at sections a worker newly has (30.2). */
  tutorial_access_offer: event("onboarding", "client", false, {
    outcome: oneOf(["shown", "accepted", "dismissed"]),
    sections: count(30),
  }),
  tutorial_step: event("onboarding", "client", false, {
    mode: oneOf(["quick", "full"]),
    key: key(),
    index: count(60),
    total: count(60),
  }),
  tutorial_finished: event("onboarding", "client", false, {
    mode: oneOf(["quick", "full"]),
    total: count(60),
    skipped: count(60),
    demo: oneOf(["kept", "deleted", "none"]),
    replay: bool(),
  }),
  tutorial_abandoned: event("onboarding", "client", false, {
    mode: oneOf(["quick", "full"]),
    step: key(),
    index: count(60),
    total: count(60),
    demo: oneOf(["kept", "deleted", "none"]),
  }),
  // The guide of every section and Grady's own guide (30.8). Never the question's text
  // (that goes, anonymised, to guide_questions for "What people ask about").
  /** The "?" of the header opened its menu (or the ? key). */
  guide_menu_opened: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    via: oneOf(["button", "key"]),
  }),
  /** A guide began: the section's quick look or everything about it, or Grady's answer played. */
  guide_started: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    guide: oneOf(["quick", "full", "custom"]),
    steps: count(60),
  }),
  guide_finished: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    guide: oneOf(["quick", "full", "custom"]),
    steps: count(60),
    done_for_me: count(60),
  }),
  guide_abandoned: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    guide: oneOf(["quick", "full", "custom"]),
    index: count(60),
    steps: count(60),
  }),
  /** "Do it for me" on a step: Grady led there or pressed what only opens something. */
  guide_done_for_me: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    action: oneOf(GUIDE_ACTIONS),
  }),
  /** Grady's own offer of help: someone seemed lost, or the first visit of a section. */
  guide_offer: event("onboarding", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
    trigger: oneOf(["dialog", "idle", "returns", "invalid", "firstVisit"]),
    outcome: oneOf(["shown", "accepted", "dismissed", "off"]),
  }),
  /** A question to Grady's guide, answered (written by /api/grady). */
  guide_question_asked: event("jarvis", "server", true, {
    section: oneOf(GUIDE_SECTION_KEYS),
    from: oneOf(["menu", "bubble", "search", "chat", "after"]),
    outcome: oneOf([...GUIDE_KINDS, "failed"]),
    cached: bool(),
    escalated: bool(),
    steps: count(20),
    dropped: count(40),
    /** How a free answer was found (32.3): the same words, a reworded question, the FAQ's version. */
    match: optional(oneOf(["exact", "similar", "faq"])),
  }),
  /** A thumb up or down on an answer of Grady's guide (32.3, written by /api/grady). */
  guide_answer_rated: event("jarvis", "server", false, {
    rating: oneOf(["up", "down"]),
  }),
  /** A question of "People often ask" opened under the guide's question field (32.3). */
  guide_faq_opened: event("jarvis", "client", false, {
    section: oneOf(GUIDE_SECTION_KEYS),
  }),
  /** "Suggest a feature" after Grady said the app has no such thing. */
  guide_idea_suggested: event("jarvis", "client", true, {
    section: oneOf(GUIDE_SECTION_KEYS),
  }),
  // The showcase (27.4): the app playing itself for a video, in a throw-away
  // stage account; counted for the presenter who started it.
  showcase_started: event("onboarding", "server", false, {
    scenario: oneOf([...SCENARIO_IDS, "all"]),
    locale: oneOf(locales),
    size: oneOf(SHOWCASE_SIZES),
    replay: bool(),
  }),
  showcase_finished: event("onboarding", "server", false, {
    scenario: oneOf([...SCENARIO_IDS, "all"]),
    outcome: oneOf(["done", "stopped", "failed"]),
    seconds: count(3600),
  }),

  // --- game ----------------------------------------------------------------
  game_mode_changed: event("game", "client", false, {
    to: oneOf(MODES),
    where: oneOf(["onboarding", "settings"]),
  }),
  path_chosen: event("game", "client", false, {
    path: key(),
    where: oneOf(["onboarding", "settings"]),
  }),
  xp_awarded: event("game", "client", false, {
    reason: oneOf(XP_REASONS),
    xp: count(10_000),
    level: count(100),
    total_xp: count(),
    streak: count(10_000),
  }),
  level_reached: event("game", "client", false, { level: count(100) }),
  achievement_earned: event("game", "client", false, { achievement: key() }),
  section_unlocked: event("game", "client", false, {
    unlock: key(),
    source: oneOf(["level", "milestone"]),
  }),
  celebration_shown: event("game", "client", false, {
    kind: oneOf(["milestone", "win", "level", "achievement", "unlock", "other"]),
    quiet: bool(),
  }),
  level_dialog_opened: event("game", "client", false, { level: count(100) }),

  // --- milestones and tasks ------------------------------------------------
  milestone_created: event("milestones", "client", true, {
    where: oneOf(["form", "onboarding", "import", "grady", "week"]),
    category: oneOf(["work", "personal"]),
    has_reward: bool(),
    has_target_date: bool(),
  }),
  milestone_updated: event("milestones", "client", true, { has_reward: bool() }),
  /** The milestone's id leads to its chapter (template and position) for "where people get stuck". */
  milestone_completed: event("milestones", "client", true, {
    milestone_id: id(),
    from_template: bool(),
    task_count: count(10_000),
    days_open: count(100_000),
    has_reward: bool(),
  }),
  milestone_reopened: event("milestones", "client", true, {}),
  milestone_deleted: event("milestones", "client", true, {}),
  milestone_review_requested: event("milestones", "client", true, { auto: bool() }),
  task_created: event("milestones", "client", true, {
    depth: count(100),
    is_subtask: bool(),
  }),
  task_updated: event("milestones", "client", true, {}),
  /** Depth is known in the milestone; the dashboard's list does not carry it. */
  task_completed: event("milestones", "client", true, {
    depth: optional(count(100)),
    is_subtask: optional(bool()),
    where: oneOf(["milestone", "dashboard"]),
  }),
  task_reopened: event("milestones", "client", true, { where: oneOf(["milestone", "dashboard"]) }),
  task_deleted: event("milestones", "client", true, { removed: count(10_000) }),
  /** Tasks given to someone or taken from them (34.1): how many, to whom, from where. */
  task_assigned: event("milestones", "client", true, {
    count: count(10_000),
    to: oneOf(["self", "other", "nobody"]),
    where: oneOf(["create", "row", "map", "bulk", "grady", "week"]),
  }),
  /** A milestone shared with the whole company, a person or a group, or the role changed (34.1). */
  milestone_shared: event("milestones", "client", true, {
    target: oneOf(["member", "group", "space"]),
    role: oneOf(["viewer", "editor"]),
    change: bool(),
  }),
  milestone_share_removed: event("milestones", "client", true, {
    target: oneOf(["member", "group", "space"]),
  }),
  /** The owner's default of who sees a new milestone. */
  milestone_default_access_set: event("milestones", "client", true, {
    access: oneOf(["none", "viewer", "editor"]),
  }),
  /** "New milestone → Week": how many unfinished tasks came over from last week. */
  milestone_week_created: event("milestones", "client", true, {
    copied: count(2000),
    where: oneOf(["form", "grady"]),
  }),
  /** The "Mine / by person" filter of a milestone. */
  milestone_tasks_filtered: event("milestones", "client", true, {
    who: oneOf(["all", "mine", "person", "nobody"]),
  }),
  tasks_reordered: event("milestones", "client", true, {}),
  /** A task moved under another task, to another level or place (move_task, map or list). */
  task_moved: event("milestones", "server", true, {
    via: oneOf(["map", "list", "keyboard", "menu", "undo"]),
    depth: count(100),
    level_changed: bool(),
  }),
  /** A mind map file turned into tasks: into a milestone (append / replace) or a new one. */
  mindmap_imported: event("milestones", "client", true, {
    format: oneOf(MINDMAP_FORMATS),
    nodes: count(5000),
    mode: oneOf(IMPORT_MODES),
    flattened: bool(),
    /** Into a milestone's tasks (default) or a mind map note (new = a new note). */
    target: optional(oneOf(["milestone", "note"])),
  }),
  /** The task map downloaded; `backup` = before replacing the tasks with an import. */
  mindmap_exported: event("milestones", "client", false, {
    format: oneOf(EXPORT_FORMATS),
    from: oneOf(["map", "list", "backup", "note", "text_note"]),
  }),
  view_selected: event("milestones", "client", false, {
    screen: oneOf(["milestones", "tasks", "company"]),
    view: oneOf(["list", "map", "path"]),
    initial: bool(),
  }),

  // --- notes ---------------------------------------------------------------
  /** A new note: empty (button, ⌘N) or from one of the prepared outlines. */
  note_created: event("notes", "client", true, {
    source: oneOf(["blank", "template", "import", "convert"]),
    where: oneOf([
      "list",
      "empty_state",
      "shortcut",
      "task",
      "milestone",
      "deal",
      "jarvis", // from Grady's answer: DB name kept from Jarvis
      "convert",
      "dashboard", // the quick action of the dashboard (28.5)
    ]),
    kind: optional(oneOf(NOTE_KINDS)),
  }),
  /** Which prepared outline was used, and whether the industry from onboarding shaped it. */
  note_template_used: event("notes", "client", true, {
    template: oneOf(NOTE_TEMPLATE_KEYS),
    industry: optional(oneOf(INDUSTRY_KEYS)),
    kind: optional(oneOf(NOTE_KINDS)),
  }),
  /** A text note shown as a mind map or a map turned into text: in place, or as a new note. */
  note_converted: event("notes", "client", true, {
    to: oneOf(NOTE_KINDS),
    how: oneOf(["replace", "new"]),
    nodes: count(5000),
  }),
  /** Grady suggested branches for a map note on request (written by /api/grady). */
  note_map_suggested: event("notes", "server", true, {
    branches: count(50),
    with_request: bool(),
  }),
  /** What the user did with Grady's suggested branches: kept or deleted, one or all. */
  note_map_suggestion_resolved: event("notes", "client", true, {
    action: oneOf(["accept", "reject"]),
    scope: oneOf(["one", "all"]),
    nodes: count(200),
  }),
  /** Moved to the trash (it can still be restored for 30 days). */
  note_deleted: event("notes", "client", true, {
    pinned: bool(),
    from: optional(oneOf(["editor", "list", "keyboard"])),
  }),
  /** A note tied to a task or a milestone: an existing one, or a new one written from it. */
  note_linked: event("notes", "client", true, {
    target: oneOf(["task", "milestone", "deal"]),
    how: oneOf(["attach", "write"]),
    template: optional(oneOf(NOTE_TEMPLATE_KEYS)),
  }),
  note_unlinked: event("notes", "client", false, {
    target: oneOf(["task", "milestone", "deal"]),
  }),
  /** A contact, deal, event or worker linked in a note's text with @ (or "Link to…"). */
  note_mention_added: event("notes", "client", true, {
    target: oneOf(["contact", "deal", "event", "worker"]),
    how: oneOf(["typed", "button"]),
  }),
  /** A record opened from its chip in a note. */
  note_mention_opened: event("notes", "client", true, {
    target: oneOf(["contact", "deal", "event", "worker"]),
  }),
  /** One of Grady's answers kept in the notes, as a new note or added to one. */
  note_saved_from_jarvis: event("notes", "client", true, { mode: oneOf(["new", "append"]) }),
  /** A folder of notes made (28.3): at the top or inside another one. */
  note_folder_created: event("notes", "client", true, { nested: bool() }),
  /** A folder renamed, recoloured or moved under another one. */
  note_folder_updated: event("notes", "client", true, {
    field: oneOf(["name", "color", "parent"]),
  }),
  /** A folder deleted; its notes stay, out of any folder. */
  note_folder_deleted: event("notes", "client", true, { notes: count(5000) }),
  /** A note put into a folder or out of every folder, by dragging or from the menu. */
  note_moved: event("notes", "client", true, {
    to: oneOf(["folder", "none"]),
    via: oneOf(["drag", "menu"]),
  }),
  /** A note or a folder shared with a member, a group or the whole company. */
  note_shared: event("notes", "client", true, {
    on: oneOf(["note", "folder"]),
    target: oneOf(["member", "group", "space"]),
    role: oneOf(["viewer", "editor"]),
    reshare: bool(),
  }),
  /** The role or "may share further" of an existing share changed. */
  note_share_updated: event("notes", "client", true, {
    on: oneOf(["note", "folder"]),
    role: oneOf(["viewer", "editor"]),
    reshare: bool(),
  }),
  note_share_removed: event("notes", "client", true, {
    on: oneOf(["note", "folder"]),
    target: oneOf(["member", "group", "space"]),
  }),
  /** "Private in this folder" switched on or off for a note in a shared folder. */
  note_folder_private_set: event("notes", "client", true, { private: bool() }),
  /** A note someone shares removed from the account's own lists. */
  note_dismissed: event("notes", "client", true, {}),
  /** An older version of a note brought back; whether the account saved it itself. */
  note_version_restored: event("notes", "client", true, {
    kind: oneOf(NOTE_KINDS),
    own: bool(),
  }),
  /** A note opened for live writing (28.4): may this person write, how many others were there. */
  note_live_opened: event("notes", "client", false, {
    writer: bool(),
    others: count(),
  }),
  /** Live writing stopped at a limit: ten people at once, or the size of the note. */
  note_live_limited: event("notes", "client", false, {
    reason: oneOf(["people", "size"]),
  }),
  /** Own changes merged with a newer stored state (a save after someone else's) or carried onto a rebuilt note. */
  note_live_merged: event("notes", "client", false, {
    from: oneOf(["save", "reopen"]),
  }),

  // --- pipeline ------------------------------------------------------------
  deal_created: event("pipeline", "client", true, {
    currency: isoCode(3),
    value: optional(number()),
    has_contact: bool(),
    /** Where the new-deal form was opened: the board, a contact's detail, Cold Calling. */
    from: optional(oneOf(["pipeline", "contact", "cold_calling", "grady"])),
  }),
  /** One field saved in the deal detail (which one, never its value). */
  deal_updated: event("pipeline", "client", true, {
    field: optional(
      oneOf([
        "title",
        "value",
        "currency",
        "expected_close_date",
        "deadline_date",
        "assignee_id",
        "description",
        "lost_reason",
      ]),
    ),
  }),
  /** The people on a deal changed (counts only, never who). */
  deal_assignees_changed: event("pipeline", "client", true, {
    added: count(20),
    removed: count(20),
    total: count(20),
    from: optional(oneOf(["detail", "create", "grady"])),
  }),
  deal_moved: event("pipeline", "client", true, {
    from_position: count(1000),
    to_position: count(1000),
    /** How long the deal sat in the stage it left. */
    hours_in_stage: count(1_000_000),
    to_won: bool(),
    to_lost: bool(),
  }),
  deal_won: event("pipeline", "client", true, {
    currency: isoCode(3),
    value: optional(number()),
    days_open: count(100_000),
  }),
  deal_lost: event("pipeline", "client", true, {
    currency: isoCode(3),
    value: optional(number()),
    has_reason: bool(),
  }),
  deal_deleted: event("pipeline", "client", true, {}),
  /** Another contact on a deal: picked or made on the spot, with a role note or not. */
  deal_contact_added: event("pipeline", "client", true, {
    primary: bool(),
    created_new: bool(),
    has_note: bool(),
  }),
  deal_contact_updated: event("pipeline", "client", true, { what: oneOf(["note", "primary"]) }),
  deal_contact_removed: event("pipeline", "client", true, { primary: bool() }),
  /**
   * Quick entry into a deal's history (33.1): where it was written, its kind,
   * whether it happened another time, how many files, colleagues and contacts
   * it names. Never the text.
   */
  deal_entry_created: event("pipeline", "server", true, {
    from: oneOf(["detail", "card", "contact", "quick", "search", "grady", "bubble"]),
    type: oneOf(ACTIVITY_TYPES),
    backdated: bool(),
    files: count(),
    mentions: count(),
    contacts: count(),
  }),
  deal_entry_updated: event("pipeline", "server", true, {
    type: oneOf(ACTIVITY_TYPES),
    own: bool(),
    files: count(),
  }),
  deal_entry_deleted: event("pipeline", "server", true, { own: bool() }),
  pipeline_stage_edited: event("pipeline", "client", true, {
    action: oneOf(["create", "rename", "reorder", "remove", "deposit"]),
  }),
  reengage_filter_used: event("pipeline", "client", false, { enabled: bool() }),
  /** A filter set above the board (which one, never its value) and how many are on now. */
  pipeline_filtered: event("pipeline", "client", false, {
    filter: oneOf(["close", "created", "idle", "tasks", "who", "contact", "amount"]),
    active: count(10),
  }),
  /** A tile of what is wrong opened, above the board or on the dashboard, with its number. */
  pipeline_health_opened: event("pipeline", "client", false, {
    tile: oneOf(["closePast", "overdueTasks", "noTask"]),
    from: oneOf(["pipeline", "dashboard"]),
    count: count(100_000),
  }),

  // --- contacts ------------------------------------------------------------
  contact_created: event("contacts", "client", true, {
    source: oneOf(["manual", "generated", "import"]),
    where: oneOf(["contacts", "pipeline", "onboarding", "grady"]),
    has_email: bool(),
    has_phone: bool(),
    has_website: bool(),
  }),
  contact_updated: event("contacts", "client", true, {
    has_email: bool(),
    has_phone: bool(),
    has_website: bool(),
  }),
  contact_deleted: event("contacts", "client", true, {}),
  /** A move from `unreached` is a call made (cold calling's "reached"). */
  contact_moved: event("contacts", "client", true, {
    from_table: oneOf(CONTACT_TABLE_KEYS),
    to_table: oneOf(CONTACT_TABLE_KEYS),
    questions: count(100),
    meeting_booked: bool(),
    reason: optional(oneOf(FAILURE_REASONS)),
  }),
  /** Contacts given to people (36.1): how many, to how many, from where; never who. */
  contacts_assigned: event("contacts", "both", true, {
    count: count(100_000),
    people: count(20),
    where: oneOf(["contacts", "detail", "company", "grady", "mcp"]),
    by_filter: bool(),
  }),
  contacts_unassigned: event("contacts", "both", true, {
    count: count(100_000),
    where: oneOf(["contacts", "detail", "grady", "mcp"]),
  }),
  contact_owner_changed: event("contacts", "both", true, {
    count: count(100_000),
    where: oneOf(["contacts", "detail", "grady", "mcp"]),
  }),
  /** The sort, filter or columns of a contact list changed (36.2): what and where, never values. */
  contact_view_changed: event("contacts", "client", true, {
    kind: oneOf(["sort", "filter", "quick", "columns", "clear"]),
    where: oneOf(["contacts", "calling"]),
    conditions: count(20),
  }),
  /** A file (or a tool call) of contacts imported at once (36.1); counts only. */
  contacts_imported: event("contacts", "both", true, {
    format: oneOf(["csv", "xlsx", "tool"]),
    created: count(100_000),
    duplicates: count(100_000),
    failed: count(100_000),
    with_owner: bool(),
    people: count(20),
    where: oneOf(["contacts", "grady", "mcp"]),
  }),
  contact_activity_logged: event("contacts", "client", true, { type: oneOf(ACTIVITY_TYPES) }),
  contact_activity_deleted: event("contacts", "client", true, {}),
  contact_duplicate_warned: event("contacts", "client", false, {
    match: oneOf(["phone", "email", "both"]),
  }),
  contact_table_edited: event("contacts", "client", true, {
    /** add_interested: the offered table "Klient má zájem" added from the editor. */
    action: oneOf(["create", "update", "reorder", "remove", "add_interested"]),
  }),
  contact_field_edited: event("contacts", "client", true, {
    action: oneOf(["create", "update", "reorder", "remove"]),
    type: optional(oneOf(FIELD_TYPES)),
    dependent: optional(bool()),
  }),

  // --- contact generation (server) ------------------------------------------
  /** Every request to Google Places, failures included; the plan's limits count `saved`. */
  places_request: event("generation", "server", false, {
    page: optional(count(10)),
    ok: bool(),
    saved: count(1000),
    results: optional(count(1000)),
    duplicates: optional(count(1000)),
    http_status: optional(count(999)),
    error_code: optional(key()),
  }),
  /** One press of Generate. */
  contacts_generated: event("generation", "server", true, {
    requested: count(1000),
    saved: count(1000),
    duplicates: count(1000),
    pages: count(10),
    exhausted: bool(),
    ok: bool(),
    error_code: optional(key()),
    at_daily_cap: bool(),
    at_monthly_cap: bool(),
    /** "Look for e-mails too" was on (31.3) and how many contacts went to the queue. */
    find_emails: optional(bool()),
    emails_queued: optional(count(1000)),
  }),
  /** Contacts sent to the e-mail lookup on their website (31.3); never addresses or sites. */
  contact_emails_requested: event("generation", "server", true, {
    origin: oneOf(["generate", "manual", "bulk"]),
    requested: count(500),
    queued: count(500),
    limited: count(500),
  }),
  /** A round of the lookup: from the open list or the daily cron. */
  contact_emails_processed: event("generation", "server", false, {
    trigger: oneOf(["list", "cron"]),
    claimed: count(100_000),
    found: count(100_000),
    none: count(100_000),
    failed: count(100_000),
    skipped: count(100_000),
  }),

  // --- cold calling ----------------------------------------------------------
  timer_started: event("cold_calling", "client", true, {}),
  /** `found_idle`: the timer had already stopped itself after 15 idle minutes. */
  timer_paused: event("cold_calling", "client", true, { found_idle: bool() }),

  // --- calendar -----------------------------------------------------------
  calendar_event_created: event("calendar", "client", true, {
    kind: oneOf(CALENDAR_KINDS),
    has_contact: bool(),
  }),
  calendar_event_updated: event("calendar", "client", true, { kind: oneOf(CALENDAR_KINDS) }),
  calendar_event_deleted: event("calendar", "client", true, {}),
  // Calendar sharing inside a company (30.3): levels and counts, never names or titles.
  calendar_share_saved: event("calendar", "client", true, {
    target: oneOf(["member", "group", "space"]),
    level: oneOf(SHARE_LEVELS),
    calendars: count(30),
    created: bool(),
  }),
  calendar_share_removed: event("calendar", "client", true, {}),
  calendar_share_requested: event("calendar", "client", true, {
    level: oneOf(SHARE_LEVELS),
    from: oneOf(["company", "messages", "calendar", "settings"]),
    with_message: bool(),
  }),
  calendar_share_request_answered: event("calendar", "client", true, {
    approved: bool(),
    level: optional(oneOf(SHARE_LEVELS)),
    changed: bool(),
  }),
  calendar_shared_event_saved: event("calendar", "client", true, { created: bool() }),
  calendar_common_time_searched: event("calendar", "client", true, {
    people: count(30),
    unknown: count(30),
    duration_min: count(480),
    windows: count(500),
  }),
  calendar_meeting_invited: event("calendar", "client", true, { attendees: count(30) }),
  calendar_invite_answered: event("calendar", "client", true, { accepted: bool() }),

  // --- scheduler (Plánovač schůzek, 24.3) -------------------------------------
  // Lengths, counts and kinds only; never a handle, a link, a name or an answer.
  scheduler_setup_completed: event("calendar", "client", true, {
    video_link: bool(),
    skipped: bool(),
  }),
  scheduler_event_type_created: event("calendar", "client", true, {
    duration: count(480),
    location: oneOf(LOCATION_KINDS),
    approval: bool(),
    preset: bool(),
  }),
  scheduler_event_type_updated: event("calendar", "client", true, {
    tab: oneOf(EVENT_TYPE_TABS),
  }),
  scheduler_event_type_toggled: event("calendar", "client", true, {
    active: bool(),
    by_owner: bool(),
  }),
  scheduler_event_type_deleted: event("calendar", "client", true, {}),
  scheduler_availability_saved: event("calendar", "client", true, {
    scope: oneOf(["profile", "type", "override"]),
    intervals: count(500),
  }),
  scheduler_link_copied: event("calendar", "client", false, { from: oneOf(LINK_SOURCES) }),
  scheduler_plan_limit_hit: event("calendar", "client", false, {}),
  calendar_subscription_added: event("calendar", "server", true, {
    provider: oneOf(CALENDAR_PROVIDERS),
    ok: bool(),
  }),
  calendar_subscription_removed: event("calendar", "client", true, {}),
  calendar_subscription_refreshed: event("calendar", "server", false, {
    ok: bool(),
    intervals: count(5000),
    error_code: optional(key()),
  }),
  calendar_feed_created: event("calendar", "server", true, { renewed: bool() }),
  // Two-way sync with Google and Apple (28.10).
  calendar_sync_connected: event("calendar", "server", true, {
    provider: oneOf(["google", "apple"]),
    calendars: count(500),
  }),
  calendar_sync_disconnected: event("calendar", "server", true, {
    provider: oneOf(["google", "apple"]),
  }),
  calendar_sync_calendars_saved: event("calendar", "server", false, {
    provider: oneOf(["google", "apple"]),
    read: count(500),
    write: bool(),
  }),
  calendar_sync_run: event("calendar", "server", false, {
    provider: oneOf(["google", "apple"]),
    trigger: oneOf(["open", "manual", "push", "cron", "change", "connect"]),
    applied: count(10_000),
    conflicts: count(1000),
    ok: bool(),
  }),
  calendar_sync_conflict: event("calendar", "server", false, {
    provider: oneOf(["google", "apple"]),
    count: count(1000),
  }),
  // Written by the booking page and the host's decisions (24.4).
  booking_held: event("calendar", "server", false, {}),
  booking_created: event("calendar", "server", true, {
    status: oneOf(["pending", "confirmed"]),
    duration: count(480),
    // A video meeting: where its call's link comes from (27.5).
    link: optional(oneOf(MEETING_LINK_SOURCES)),
    // Booked on the public page, or in the app for a contact (30.4).
    source: optional(oneOf(BOOKING_SOURCES)),
  }),
  // The scheduler's own calendars (30.4): what counts as busy, where bookings go.
  scheduler_calendar_sources_saved: event("calendar", "client", true, {
    scope: oneOf(["profile", "type"]),
    gradus: bool(),
    calendars: count(200),
    subscriptions: count(20),
    write: bool(),
    // A type back on the profile's sources.
    inherit: optional(bool()),
  }),
  // Settings → Work → Cold Calling: whose meetings the callers book (30.4).
  cold_calling_meeting_settings_saved: event("calendar", "client", true, {
    host_mode: oneOf(HOST_MODES),
    type_set: bool(),
    type_locked: bool(),
    ignore_notice: bool(),
  }),
  // The meeting dialog with the shared picker (Cold Calling, a contact, a deal).
  booking_dialog_opened: event("calendar", "client", true, {
    from: oneOf(BOOKING_DIALOG_SOURCES),
    // The caller had no scheduler and got the one step of working hours.
    setup: bool(),
  }),
  booking_from_app: event("calendar", "server", true, {
    from: oneOf([...BOOKING_DIALOG_SOURCES, "grady"]),
    host: oneOf(["self", "other"]),
    // "Book anyway" over a busy time or outside the hours.
    forced: bool(),
    emailed: bool(),
    // The contact moved into "Meeting scheduled" with it.
    moved: bool(),
  }),
  booking_confirmed: event("calendar", "server", true, {}),
  booking_declined: event("calendar", "server", true, {}),
  booking_cancelled: event("calendar", "server", true, { by: oneOf(["host", "guest"]) }),
  booking_rescheduled: event("calendar", "server", true, { by: oneOf(["host", "guest"]) }),
  booking_no_show: event("calendar", "server", true, { no_show: bool() }),
  booking_survey_dismissed: event("calendar", "server", false, {}),
  booking_link_changed: event("calendar", "server", true, {
    link: oneOf(["own", "default"]),
    emailed: bool(),
  }),

  // --- finance -------------------------------------------------------------
  transaction_created: event("finance", "client", true, {
    type: oneOf(["income", "expense"]),
    currency: isoCode(3),
    has_category: bool(),
  }),
  transaction_updated: event("finance", "client", true, { type: oneOf(["income", "expense"]) }),
  transaction_deleted: event("finance", "client", true, {}),
  transaction_confirmed: event("finance", "client", true, {}),
  recurring_payment_saved: event("finance", "client", true, {
    created: bool(),
    type: oneOf(["income", "expense"]),
    frequency: oneOf(RECURRING_FREQUENCIES),
  }),
  recurring_payment_toggled: event("finance", "client", true, { active: bool() }),
  recurring_payment_deleted: event("finance", "client", true, {}),
  // Issuing, sending, paying and cancelling are recorded by the server actions.
  invoice_issued: event("finance", "server", true, {
    style: oneOf(INVOICE_STYLES),
    vat_payer: bool(),
    qr: bool(),
    from_deal: bool(),
    items: count(100),
  }),
  invoice_sent: event("finance", "server", true, { cc_self: bool() }),
  invoice_paid: event("finance", "server", true, {}),
  invoice_cancelled: event("finance", "server", true, {}),
  invoice_profile_saved: event("finance", "server", true, { created: bool(), vat_payer: bool() }),
  // The month plan (21.1): counts and enums only, never names or amounts.
  finance_plan_month_created: event("finance", "client", true, {
    from: oneOf(["empty", "previous", "import"]),
    mode: optional(oneOf(CARRY_MODES)),
    rows: count(300),
    recurring: count(300),
    invoices: count(300),
  }),
  finance_plan_month_updated: event("finance", "client", true, {
    field: oneOf(["opening", "reserve", "closed"]),
  }),
  finance_plan_cell_saved: event("finance", "client", true, {
    kind: oneOf(["income", "expense"]),
    expression: bool(),
    cleared: bool(),
  }),
  finance_plan_row_added: event("finance", "client", true, {
    kind: oneOf(["income", "expense"]),
    from: oneOf(["typed", "pipeline"]),
  }),
  finance_plan_row_updated: event("finance", "client", true, { change: oneOf(["rename", "move"]) }),
  finance_plan_row_deleted: event("finance", "client", true, {
    kind: oneOf(["income", "expense"]),
    had_numbers: bool(),
  }),
  finance_plan_view_changed: event("finance", "client", false, { view: oneOf(PLAN_VIEWS) }),
  finance_plan_exported: event("finance", "client", false, { format: oneOf(["csv", "xlsx"]) }),
  finance_plan_imported: event("finance", "client", true, { rows: count(300), replaced: bool() }),
  /** Before 16.3, from the browser; kept for the history. */
  invoice_paid_marked: event("finance", "client", true, {}),
  invoice_deleted: event("finance", "client", true, {}),

  // --- sales tasks (Úkoly) ---------------------------------------------------
  // Lengths and delays in minutes; never a title, a note or who it is for.
  crm_task_created: event("pipeline", "client", true, {
    from: oneOf(["deal", "contact", "tasks", "grady"]),
    duration: count(1440),
    assigned_to_other: bool(),
    has_deal: bool(),
    has_contact: bool(),
  }),
  crm_task_updated: event("pipeline", "client", true, { via: oneOf(["form", "calendar"]) }),
  crm_task_completed: event("pipeline", "client", true, {
    duration: count(1440),
    delay_minutes: number(),
    has_note: bool(),
  }),
  crm_task_reopened: event("pipeline", "client", true, {}),
  crm_task_deleted: event("pipeline", "client", true, {}),

  // --- price lists (36.3): counts and choices only, never a name, a price or a code ---
  price_list_opened: event("pipeline", "client", true, {
    view: oneOf(["overview", "editor"]),
  }),
  price_list_created: event("pipeline", "both", true, {
    via: oneOf(["editor", "sample", "import", "grady", "mcp"]),
    items: count(5000),
  }),
  price_list_updated: event("pipeline", "both", true, {
    what: oneOf(["name", "currency", "note", "archive", "restore"]),
  }),
  price_list_deleted: event("pipeline", "both", true, { items: count(5000) }),
  price_items_added: event("pipeline", "both", true, {
    via: oneOf(["row", "paste", "import", "duplicate", "move", "grady", "mcp"]),
    count: count(5000),
  }),
  price_item_changed: event("pipeline", "both", true, {
    field: oneOf(["code", "name", "description", "unit", "price", "vat"]),
  }),
  price_item_removed: event("pipeline", "both", true, {
    kind: oneOf(["archive", "restore", "delete"]),
  }),
  price_list_exported: event("pipeline", "client", true, {
    format: oneOf(["csv", "xlsx"]),
    items: count(5000),
  }),
  // --- offers (36.4): counts and choices only, never names, amounts or texts --
  offer_created: event("pipeline", "both", true, {
    from: oneOf(["deal", "card", "grady", "mcp"]),
    items: count(200),
    from_price_list: count(200),
  }),
  offer_updated: event("pipeline", "both", true, {
    via: oneOf(["editor", "grady", "mcp"]),
    items: count(200),
    groups: count(200),
    optional: count(200),
    changed_prices: count(200),
    discount: oneOf(["none", "percent", "amount"]),
  }),
  offer_version_created: event("pipeline", "both", true, { version: count(1000) }),
  offer_sent: event("pipeline", "server", true, {
    version: count(1000),
    again: bool(),
    cc_self: bool(),
    via: oneOf(["editor", "grady", "mcp"]),
  }),
  offer_viewed: event("pipeline", "server", false, {}),
  offer_accepted: event("pipeline", "server", false, {
    optional_chosen: count(200),
    with_message: bool(),
  }),
  offer_declined: event("pipeline", "server", false, { with_message: bool() }),
  offer_pdf_downloaded: event("pipeline", "server", false, { public: bool() }),
  offer_invoiced: event("pipeline", "server", true, {
    items: count(100),
    via: oneOf(["app", "grady", "mcp"]),
  }),
  offer_value_applied: event("pipeline", "client", true, {}),
  offer_profile_saved: event("pipeline", "client", true, { created: bool(), logo: bool() }),

  // --- comments, files, links and relays of every kind of task (34.2) --------
  // Kinds, counts and choices only; never the text, a name, an address or a file name.
  task_comment_added: event("milestones", "both", true, {
    kind: oneOf(TASK_KINDS),
    mentions: count(10),
    needs_action: bool(),
    records: count(20),
    via: oneOf(["app", "grady", "mcp"]),
  }),
  task_comment_edited: event("milestones", "both", true, { kind: oneOf(TASK_KINDS) }),
  task_comment_deleted: event("milestones", "both", true, { kind: oneOf(TASK_KINDS) }),
  task_comment_resolved: event("milestones", "both", true, {
    kind: oneOf(TASK_KINDS),
    resolved: bool(),
    all: bool(),
  }),
  task_link_added: event("milestones", "both", true, {
    kind: oneOf(TASK_KINDS),
    link_kind: oneOf(LINK_KINDS),
    in_comment: bool(),
    how: oneOf(["button", "paste", "grady", "mcp"]),
  }),
  task_link_removed: event("milestones", "both", true, { kind: oneOf(TASK_KINDS) }),
  task_file_added: event("milestones", "both", true, {
    kind: oneOf(TASK_KINDS),
    preview: oneOf(["image", "pdf", "video", "other"]),
    size_mb: count(25),
    in_comment: bool(),
    how: oneOf(["button", "drop", "paste", "grady", "mcp"]),
  }),
  task_file_removed: event("milestones", "both", true, { kind: oneOf(TASK_KINDS) }),
  task_dependency_set: event("milestones", "both", true, {
    blocker_kind: oneOf(RELAY_KINDS),
    blocked_kind: oneOf(RELAY_KINDS),
  }),
  task_dependency_removed: event("milestones", "both", true, {}),
  /** "The comments are handled?" before ticking off a task with open ones. */
  task_review_gate: event("milestones", "client", false, {
    kind: oneOf(TASK_KINDS),
    open: count(100),
    choice: oneOf(["resolve", "cancel"]),
  }),
  task_relay_arrows_toggled: event("milestones", "client", false, { on: bool() }),
  task_notifications_saved: event("settings", "client", true, {
    mentions: oneOf(["instant", "digest", "off"]),
    other: oneOf(["instant", "digest", "off"]),
  }),
  /** An e-mail about tasks went out: at once or as the morning digest. */
  task_email_sent: event("email", "server", false, {
    mode: oneOf(["instant", "digest"]),
    lines: count(200),
    tasks: count(200),
  }),
  task_created_via_filtered: event("milestones", "client", false, { where: oneOf(["tasks"]) }),

  // --- company (the workers section) ---------------------------------------
  /** `target`: the invite waits for an existing account in the app, or a link for a new person (22.5). */
  worker_invited: event("workers", "client", true, {
    with_manager: optional(bool()),
    groups: optional(count(200)),
    target: optional(oneOf(["account", "link"])),
    /** "What they'll be able to do" before the invite (30.2). */
    template: optional(oneOf(["sales", "coldCaller", "assistant", "accountant", "all", "custom"])),
    widgets_limited: optional(bool()),
    reward_template: optional(
      oneOf(["coldCaller", "salesCommission", "developer", "assistant", "none"]),
    ),
    dashboard: optional(oneOf(["auto", "space", "group", "system"])),
  }),
  /** A waiting invite changed before it was accepted (30.2): which parts, never names. */
  worker_invite_edited: event("workers", "client", true, {
    rights: bool(),
    widgets: bool(),
    place: bool(),
    dashboard: bool(),
  }),
  worker_invite_renewed: event("workers", "client", true, {}),
  /** The owner looked somebody up to invite by @username or short id (28.1); never what was typed. */
  worker_invite_lookup: event("workers", "server", false, {
    outcome: oneOf(["found", "not_found", "limited", "invalid"]),
    kind: oneOf(["username", "id"]),
  }),
  /** At the registration with the code, or in the app by an existing account. */
  worker_invite_accepted: event("workers", "server", false, {
    via: optional(oneOf(["signup", "app"])),
  }),
  worker_invite_declined: event("workers", "server", false, {}),
  /** An invite link opened (27.1): what it said and what it offered; opening never uses it up. */
  worker_invite_link_opened: event("workers", "server", false, {
    state: oneOf(["open", "expired", "used", "declined", "replaced", "revoked", "unknown"]),
    view: oneOf(["register", "sign_in", "accept", "other_account", "problem"]),
    signed_in: bool(),
  }),
  /** "Ask for a new one" on a link that no longer works; the owner gets a notification. */
  worker_invite_new_requested: event("workers", "server", false, {
    state: oneOf(["expired", "used", "declined", "replaced", "revoked", "unknown"]),
    sent: bool(),
  }),
  worker_updated: event("workers", "client", true, {}),
  worker_permissions_saved: event("workers", "client", true, {
    view_sections: count(20),
    edit_sections: count(20),
  }),
  worker_task_saved: event("workers", "client", true, { created: bool() }),
  worker_task_status_changed: event("workers", "client", true, {
    status: oneOf(["open", "done"]),
    by: oneOf(["owner", "worker"]),
  }),
  worker_task_deleted: event("workers", "client", true, {}),
  worker_earnings_approved: event("workers", "client", true, {
    all: bool(),
    count: optional(count(10_000)),
  }),
  worker_payment_recorded: event("workers", "client", true, {}),
  work_timer_started: event("workers", "client", true, {}),
  work_timer_paused: event("workers", "client", true, { found_idle: bool() }),
  reward_rules_confirmed: event("workers", "client", true, { rules: count(1000) }),
  /** Worker reward plans (28.2): never amounts, names or notes. */
  reward_plan_created: event("workers", "client", true, {
    template: oneOf(["none", ...REWARD_TEMPLATES]),
    rules: count(RULES_PER_PLAN),
  }),
  reward_plan_updated: event("workers", "client", true, {
    field: oneOf(["approval", "dates", "notes", "name", "currency"]),
    approval: optional(oneOf(["auto", "manual"])),
  }),
  /** A rule of the plan saved (29.1: an event with conditions and a reward); never amounts. */
  reward_rule_saved: event("workers", "client", true, {
    event: oneOf(REWARD_EVENTS),
    reward: oneOf(REWARD_TYPES),
    created: bool(),
    capped: bool(),
    bonus: bool(),
    filtered: bool(),
    active: bool(),
  }),
  reward_rule_deleted: event("workers", "client", true, { event: oneOf(REWARD_EVENTS) }),
  /** "Try it": a dry run of a rule on the person's last 30 days (nothing written). */
  reward_rule_tried: event("workers", "client", true, {
    event: oneOf(REWARD_EVENTS),
    from: oneOf(["editor", "grady"]),
  }),
  /** Two rules on one event: they add up, or only the highest pays. */
  reward_rules_stacked: event("workers", "client", true, {
    stack: oneOf(["sum", "max"]),
    rules: count(RULES_PER_PLAN),
  }),
  /** Grady turned the owner's description into proposed rules (reward_setup). */
  reward_setup_suggested: event("workers", "server", true, {
    changes: count(50),
    questions: count(10),
    unsupported: count(20),
    editing: bool(),
  }),
  /** The owner saved Grady's proposed rules (in the plan or through the chat). */
  reward_setup_applied: event("workers", "client", true, {
    from: oneOf(["plan", "grady"]),
    added: count(50),
    updated: count(50),
    removed: count(50),
  }),
  reward_template_applied: event("workers", "client", true, {
    template: oneOf(REWARD_TEMPLATES),
    rules: count(RULES_PER_PLAN),
  }),
  reward_manual_added: event("workers", "client", true, {
    deduction: bool(),
    linked: optional(oneOf(["crm_task", "worker_task", "task", "deal", "milestone"])),
  }),
  reward_entries_reviewed: event("workers", "client", true, {
    action: oneOf(["approve", "reject", "pending"]),
    count: count(10_000),
    from: oneOf(["worker", "company"]),
  }),
  reward_entry_edited: event("workers", "client", true, {}),
  reward_payout_recorded: event("workers", "client", true, {
    entries: count(10_000),
    from: oneOf(["worker", "company"]),
  }),
  reward_payouts_exported: event("workers", "client", false, { rows: count(100_000) }),
  reward_price_set: event("workers", "client", true, {
    source: oneOf(["crm_task", "worker_task", "task", "deal", "milestone"]),
    cleared: bool(),
    from_default: bool(),
  }),
  /** A worker put under another manager (or right under the owner), their branch along. */
  worker_moved: event("workers", "client", true, {
    via: oneOf(["list", "map", "menu"]),
    depth: count(100),
    to_owner: bool(),
  }),
  worker_group_created: event("workers", "client", true, { members: count(500) }),
  worker_group_updated: event("workers", "client", true, {
    added: count(500),
    removed: count(500),
  }),
  worker_group_deleted: event("workers", "client", true, { members: count(500) }),
  /** The dashboard of a person opened (who looks: the owner, the person, another worker). */
  worker_dashboard_opened: event("workers", "client", false, {
    tab: oneOf(["overview", "rights", "environment", "work", "documents", "team", "rewards"]),
    viewer: oneOf(["owner", "self", "other"]),
  }),
  /** Details of a person changed in place; which kind of field, never its value. */
  worker_profile_updated: event("workers", "client", true, {
    field: oneOf([
      "first_name",
      "last_name",
      "email",
      "phone",
      "job_title",
      "description",
      "photo",
      "groups",
    ]),
    by: oneOf(["owner", "self", "other"]),
  }),
  worker_permission_template_applied: event("workers", "client", true, {
    template: oneOf(["sales", "coldCaller", "assistant", "accountant", "all"]),
  }),
  /** A section of the Rights editor set to off or all (32.1); "selected" comes from a finer switch. */
  worker_section_mode_set: event("workers", "client", true, {
    section: oneOf([...RIGHTS_SECTIONS]),
    mode: oneOf(["off", "all"]),
  }),
  /** Which records a worker sees (32.1): whether tables, move targets or stages are narrowed. */
  worker_scope_saved: event("workers", "client", true, {
    tables: bool(),
    moves: bool(),
    stages: bool(),
    full: bool(),
    /** "Which contacts they see": only their own (36.1). */
    own: optional(bool()),
  }),
  /** "Keep N contacts of a table" switched on or off for a worker (36.1). */
  worker_contact_refill_saved: event("workers", "client", true, {
    on: bool(),
    target: count(500),
  }),
  /** "View as …": the owner looks at the app through a worker's eyes (32.1). */
  worker_preview_started: event("workers", "client", true, {}),
  worker_preview_ended: event("workers", "client", true, {}),
  /** A worker asked for a section they do not have; the owner opened it with one click. */
  section_access_requested: event("workers", "client", true, {
    section: oneOf([...RIGHTS_SECTIONS]),
  }),
  section_access_approved: event("workers", "client", true, {
    section: oneOf([...RIGHTS_SECTIONS]),
  }),
  /** The menu the owner set as a worker's default (32.1). */
  worker_nav_default_saved: event("workers", "client", true, {
    mode: optional(oneOf(["groups", "custom"])),
    hidden: count(30),
    pinned: count(30),
    reset: bool(),
  }),
  worker_document_uploaded: event("workers", "client", true, {
    kind: oneOf(["pdf", "image", "office", "text"]),
    size_kb: count(20_480),
  }),
  worker_document_renamed: event("workers", "client", true, {}),
  worker_document_deleted: event("workers", "client", true, {}),
  /** A worker removed from the company, with how much was handed over and to whom. */
  worker_removed: event("workers", "client", true, {
    deals: count(10_000),
    tasks: count(10_000),
    to: oneOf(["owner", "worker", "nobody"]),
  }),

  // --- messages ------------------------------------------------------------
  /** A message of Messages, recorded by the server: where, and how many files and mentions. */
  chat_message_sent: event("messages", "server", true, {
    kind: oneOf(["group", "direct"]),
    files: count(5),
    mentions: count(100),
    reply: bool(),
  }),
  chat_message_edited: event("messages", "client", true, { kind: oneOf(["group", "direct"]) }),
  /** A message deleted by its sender, or by the owner of the space. */
  chat_message_deleted: event("messages", "client", true, {
    kind: oneOf(["group", "direct"]),
    by: oneOf(["sender", "owner"]),
  }),
  /** A conversation silenced or let speak again, for oneself or (the owner) for everyone. */
  chat_conversation_muted: event("messages", "client", false, {
    muted: bool(),
    scope: oneOf(["me", "all"]),
  }),
  chat_conversation_exported: event("messages", "server", false, {
    kind: oneOf(["group", "direct"]),
    messages: count(20_000),
  }),
  /** The e-mail about direct messages and mentions to a member who was away. */
  chat_email_sent: event("messages", "server", false, {
    conversations: count(20),
    mentions: count(10_000),
  }),

  // --- search --------------------------------------------------------------
  search_opened: event("search", "client", false, { via: oneOf(["shortcut", "click"]) }),
  search_performed: event("search", "client", false, {
    query_length: count(500),
    results: count(1000),
    filtered: bool(),
  }),
  search_result_opened: event("search", "client", false, {
    kind: key(),
    position: count(1000),
  }),
  search_quick_action_used: event("search", "client", false, { action: key() }),

  // --- e-mail --------------------------------------------------------------
  email_sent: event("email", "client", true, {
    attachments: count(20),
    used_ai_draft: bool(),
    from_deal: bool(),
  }),
  email_draft_requested: event("email", "client", true, {
    ok: bool(),
    error_code: optional(key()),
  }),

  // --- Grady --------------------------------------------------------------
  // Event names and their area "jarvis" are rows of analytics_event_catalog:
  // DB name kept from Jarvis.
  jarvis_opened: event("jarvis", "client", false, {}),
  jarvis_message_sent: event("jarvis", "server", true, {
    new_conversation: bool(),
    attachments: count(10),
    message_length: count(100_000),
    ok: bool(),
    error_code: optional(key()),
    // Step 31.1: how the message was fitted to its cost (no text, no names).
    tools_offered: optional(count(200)),
    context_cuts: optional(count(10)),
    downgraded: optional(bool()),
    files_full: optional(bool()),
  }),
  jarvis_file_attached: event("jarvis", "server", false, {
    kind: optional(oneOf(FILE_KINDS)),
    size_kb: optional(count(20_000)),
  }),
  jarvis_file_rejected: event("jarvis", "server", false, { reason: oneOf(FILE_ERRORS) }),
  jarvis_limit_reached: event("jarvis", "server", false, { feature: key() }),
  /**
   * A model call that did not happen: the monthly budget is used up, or the
   * API refused for lack of credit (error_code: billing_error,
   * enforced_spend_limit_reached). A system event: the credits are shared.
   * One user's own cap or block (user_cap, user_blocked) is recorded on that
   * user, so is the cap of the company they worked in (space_cap, 22.5).
   */
  /**
   * Grady's tools (26.2): a change done in the chat on the user's word, a
   * confirmed or cancelled proposal, an undo, a failure. The tool's name and
   * section only, never the input, a name or a text.
   */
  grady_action_done: event("jarvis", "server", true, {
    tool: key(),
    section: key(),
    risk: oneOf(["instant", "confirm"]),
    via: oneOf(["chat", "meeting_notes"]),
  }),
  // Connected apps over MCP (28.8): registration, consent, level, calls; never names or contents.
  mcp_client_registered: event("jarvis", "server", false, {}),
  mcp_client_connected: event("jarvis", "server", true, {
    level: oneOf(MCP_LEVELS),
    companies: count(50),
    own: bool(),
  }),
  mcp_client_disconnected: event("jarvis", "server", true, { by: oneOf(["user"]) }),
  mcp_level_changed: event("jarvis", "server", false, {
    from: oneOf(MCP_LEVELS),
    to: oneOf(MCP_LEVELS),
  }),
  mcp_tool_called: event("jarvis", "server", true, {
    tool: key(),
    level: oneOf(["read", "write", "delete"]),
    ok: bool(),
  }),
  mcp_space_switched: event("jarvis", "server", false, { own: bool() }),
  mcp_company_toggled: event("workers", "server", false, { enabled: bool() }),
  /** Something deleted through Grady or a connected app came back from the trash (28.8). */
  trash_restored: event("jarvis", "server", false, {
    kind: oneOf(TRASH_KINDS),
    via: oneOf(["tool", "settings"]),
  }),
  grady_action_confirmed: event("jarvis", "server", true, { tool: key() }),
  grady_action_rejected: event("jarvis", "server", false, { tool: key() }),
  grady_action_undone: event("jarvis", "server", true, { tool: key() }),
  grady_action_failed: event("jarvis", "server", false, { tool: key(), error_code: key() }),
  jarvis_paused: event("jarvis", "server", false, {
    feature: key(),
    reason: oneOf(["budget", "credits", "user_cap", "user_blocked", "space_cap"]),
    error_code: optional(key()),
  }),
  /** A bubble shown and every reaction to it (Do = accept, Show = open, Later, Close). */
  jarvis_proactive_reacted: event("jarvis", "server", false, {
    reaction: oneOf(PROACTIVE_REACTIONS),
    kind: oneOf(PROACTIVE_KINDS),
    type: optional(key()),
    tasks_created: optional(count(100)),
    question: optional(key()),
  }),
  /** A card in Grady's panel: used (open, ask, undo) or dismissed. */
  jarvis_suggestion_reacted: event("jarvis", "client", false, {
    reaction: oneOf(["used", "dismissed"]),
    action: oneOf(["open", "ask", "undoTask"]),
  }),
  /** Something Grady did on his own, shown with an Undo. */
  jarvis_auto_action: event("jarvis", "server", false, { action: key() }),
  jarvis_auto_action_undone: event("jarvis", "client", true, { action: key() }),
  sales_analysis_requested: event("jarvis", "client", true, { ok: bool() }),
  /** Thumb up/down on one of Grady's answers. */
  jarvis_message_rated: event("jarvis", "server", false, { rating: oneOf(["up", "down"]) }),
  /** Grady's one-time introduction of Notes: shown, then opened or closed. */
  jarvis_notes_intro: event("jarvis", "client", false, {
    action: oneOf(["shown", "open", "close"]),
  }),
  /** Grady's one-time "you have a new username" to accounts from before 34.4. */
  jarvis_username_notice: event("jarvis", "client", false, {
    action: oneOf(["shown", "open", "close"]),
  }),

  // --- dashboard of widgets (28.5) -----------------------------------------
  /** Editing began: the Edit button or a long press on a widget. */
  dashboard_edit_started: event("dashboard", "client", false, {
    via: oneOf(["button", "long_press"]),
    /** Editing the owner's default of the company, a group or a person. */
    template: optional(oneOf(["space", "group", "worker"])),
  }),
  dashboard_widget_added: event("dashboard", "client", true, {
    widget: oneOf(WIDGET_KEYS),
    size: oneOf(WIDGET_SIZES),
    count: count(40),
  }),
  dashboard_widget_removed: event("dashboard", "client", true, { widget: oneOf(WIDGET_KEYS) }),
  dashboard_widget_resized: event("dashboard", "client", true, {
    widget: oneOf(WIDGET_KEYS),
    size: oneOf(WIDGET_SIZES),
  }),
  dashboard_widget_moved: event("dashboard", "client", true, { widget: oneOf(WIDGET_KEYS) }),
  dashboard_widget_settings_saved: event("dashboard", "client", true, {
    widget: oneOf(WIDGET_KEYS),
  }),
  /** A widget opened into its detail (a tap, or a link `?widget=`). */
  dashboard_widget_opened: event("dashboard", "client", false, {
    widget: oneOf(WIDGET_KEYS),
    size: oneOf(WIDGET_SIZES),
  }),
  dashboard_layout_created: event("dashboard", "client", true, { count: count(6) }),
  dashboard_layout_renamed: event("dashboard", "client", true, {}),
  dashboard_layout_deleted: event("dashboard", "client", true, { count: count(6) }),
  /** "Reset to default" / "Back to the company's": to the system's or the company's default. */
  dashboard_layout_reset: event("dashboard", "client", true, {
    to: oneOf(["system", "company"]),
  }),
  /** "The company has a new dashboard": taken or kept the own one. */
  dashboard_default_offer: event("dashboard", "client", true, {
    action: oneOf(["adopted", "kept"]),
  }),
  /** The owner saved a default dashboard for the company, a group or a person. */
  dashboard_default_saved: event("workers", "client", true, {
    target: oneOf(["space", "group", "worker"]),
    widgets: count(40),
  }),
  /** The owner set which widgets a worker may use (`all`: no limit). */
  dashboard_widgets_allowed: event("workers", "client", true, {
    allowed: count(60),
    all: bool(),
  }),

  // --- meeting notes and company activity (28.7) ------------------------------
  /** "Paste meeting notes" opened at a deal, a contact or a calendar meeting. */
  meeting_notes_opened: event("pipeline", "client", false, { from: oneOf(MEETING_TARGETS) }),
  /** Grady proposed changes from a meeting: how much of each, never the text. */
  meeting_notes_analyzed: event("pipeline", "server", true, {
    from: oneOf(MEETING_TARGETS),
    parts: count(20),
    tasks: count(30),
    contacts: count(20),
    stage: bool(),
    deal_fields: bool(),
    note: bool(),
  }),
  /** The user confirmed the proposal: what was made (one action, one Undo). */
  meeting_notes_applied: event("pipeline", "server", true, {
    from: oneOf(MEETING_TARGETS),
    changes: count(60),
    tasks: count(30),
    contacts: count(20),
    stage: bool(),
    transcript: bool(),
    error_code: optional(key()),
  }),
  /** Company → Activity opened or filtered. */
  company_activity_viewed: event("workers", "client", false, {
    by_person: bool(),
    by_group: bool(),
    by_kind: bool(),
    period: oneOf(["today", "week", "month", "quarter"]),
  }),

  // --- feedback --------------------------------------------------------------
  /** The former "would you recommend" question; kept for its history, no longer sent. */
  nps_submitted: event("platform", "client", false, { score: count(10) }),
  nps_dismissed: event("platform", "client", false, {}),
  /** Satisfaction survey on the dashboard: 1–5 and whether each text was filled in, never the text. */
  satisfaction_submitted: event("platform", "client", false, {
    satisfaction: count(5),
    liked: bool(),
    improve: bool(),
  }),
  /** `paused`: the third close in a row, so the survey waits a month. */
  satisfaction_dismissed: event("platform", "client", false, {
    streak: count(3),
    paused: bool(),
  }),
  /**
   * A report was stored: "Send feedback" on the error page (a repeated click
   * stores nothing) or the "Report a problem" dialog (its kind, whether a
   * screenshot came with it, how many console lines).
   */
  bug_report_sent: event("platform", "server", false, {
    source: oneOf(["error_page", "report", "support"]),
    described: bool(),
    signed_in: bool(),
    kind: optional(oneOf(["bug", "idea", "confusing"])),
    screenshot: optional(bool()),
    /** Files attached beside the screenshot (kept after the server's check). */
    attachments: optional(count(5)),
    console_errors: optional(count(20)),
  }),
  /**
   * The bar "Add Gradus to your home screen" came on screen (32.5), at most
   * once a day: the guide it offers and whether the browser's own install
   * button can be pressed from it.
   */
  pwa_prompt_shown: event("platform", "client", false, {
    platform: oneOf(DETECTED_PLATFORMS),
    can_install: bool(),
  }),
  /**
   * Gradus was installed (32.5): from the bar, the guide (Settings, the
   * website), the browser's own button, or seen as the first start of the
   * installed app on a device that says nothing about installing (iOS).
   */
  pwa_installed: event("platform", "client", false, {
    platform: oneOf(DETECTED_PLATFORMS),
    via: oneOf(["prompt", "guide", "browser", "launch"]),
  }),
  /** The "Report a problem" dialog opened, and from where. */
  bug_report_opened: event("platform", "client", false, {
    // "jarvis" = Grady's panel: DB name kept from Jarvis; "grady_chat" = the button under his answer.
    via: oneOf(["account_menu", "more_panel", "jarvis", "grady_chat", "shortcut"]),
  }),
  /** The administration moved a report to another status. */
  bug_report_status_changed: event("platform", "server", false, {
    status: oneOf(["new", "in_progress", "fixed", "cannot_reproduce"]),
    notified: bool(),
  }),
  /** The welcome e-mail to a tester with an invitation went out (or failed). */
  welcome_email_sent: event("platform", "server", false, { ok: bool() }),
  /**
   * The daily summary to an administrator (30.1): sent now or scheduled for
   * their hour, a calm day or not, with money or without (limited admin),
   * left out by "only when there is news", or a preview from the settings.
   */
  /**
   * A tracked link of the marketing (34.3), made in the administration or
   * through the connector; `reused` = the same channel, campaign, content and
   * page already had one. Never the campaign's or content's text.
   */
  marketing_link_created: event("platform", "server", false, {
    channel: oneOf(TRACKED_CHANNEL_KEYS),
    via: oneOf(["admin", "mcp"]),
    reused: bool(),
  }),
  /** One batch of the waitlist's invitation (34.3): how many went out, never who. */
  waitlist_invites_sent: event("platform", "server", false, {
    sent: count(1000),
    failed: count(1000),
    promo: bool(),
  }),
  admin_digest_sent: event("platform", "server", false, {
    outcome: oneOf(["scheduled", "sent", "skipped", "failed"]),
    calm: bool(),
    money: bool(),
    preview: bool(),
  }),
  /** An administrator changed their daily summary (on, hour, only news, zone). */
  admin_digest_prefs_saved: event("platform", "server", false, {
    enabled: bool(),
    only_news: bool(),
    hour: count(23),
    own_zone: bool(),
  }),

  // --- plan and trial ------------------------------------------------------
  plan_interest_clicked: event("plan", "server", false, { plan: oneOf(PAID_PLANS), ok: bool() }),
  /**
   * Settings → Subscription: another plan or billing period was asked for.
   * Up applies now, down at the end of the period, the current plan drops a
   * scheduled change (`when: none`). No gateway yet: nothing was charged.
   */
  subscription_change_requested: event("plan", "server", false, {
    from_plan: oneOf(PAID_PLANS),
    to_plan: oneOf(PAID_PLANS),
    billing: oneOf(BILLINGS),
    direction: oneOf(["upgrade", "downgrade", "same"]),
    when: oneOf(["immediate", "scheduled", "none"]),
    trialing: bool(),
  }),
  /** The subscription was cancelled for the end of its period; the reason as a key, never its text. */
  subscription_cancelled: event("plan", "server", false, {
    plan: oneOf(PAID_PLANS),
    billing: oneOf(BILLINGS),
    reason: oneOf(CANCEL_REASONS),
    with_note: bool(),
    trialing: bool(),
  }),
  /**
   * An account used a partner's promo code (step 22.2): the code only as a
   * keyed hash, never its text; where, what it gives, and whether it made a
   * running trial longer.
   */
  promo_redeemed: event("plan", "server", false, {
    code_hash: hash(),
    source: oneOf(PROMO_SOURCES),
    benefit: oneOf(PROMO_BENEFITS),
    trial_extended: bool(),
  }),
  trial_notice_shown: event("plan", "client", false, {
    days_left: count(1000),
    expired: bool(),
  }),
  /**
   * Payments through Stripe (step 23.1), all from the server: an owner opened
   * a Checkout (from where, whether a promo code goes with it), the Checkout
   * was paid, a subscription's invoice was paid (the account's first one or
   * not), failed (which attempt) or refunded. Never an amount, a name or an
   * e-mail.
   */
  checkout_started: event("plan", "server", false, {
    plan: oneOf(PAID_PLANS),
    billing: oneOf(BILLINGS),
    currency: isoCode(3),
    with_promo: bool(),
    from: oneOf(CHECKOUT_SOURCES),
  }),
  checkout_completed: event("plan", "server", false, {
    plan: oneOf(PAID_PLANS),
    billing: oneOf(BILLINGS),
    currency: isoCode(3),
  }),
  payment_succeeded: event("plan", "server", false, {
    plan: oneOf(PAID_PLANS),
    billing: oneOf(BILLINGS),
    currency: isoCode(3),
    first: bool(),
  }),
  payment_failed: event("plan", "server", false, {
    attempt: count(100),
    plan: optional(oneOf(PAID_PLANS)),
    billing: optional(oneOf(BILLINGS)),
  }),
  payment_refunded: event("plan", "server", false, {
    currency: isoCode(3),
    plan: optional(oneOf(PAID_PLANS)),
  }),
  /** An add-on switched on or off in Settings → Subscription (step 24.1); `charged` = through Stripe. */
  add_on_changed: event("plan", "server", false, {
    add_on: oneOf(ADD_ONS),
    on: bool(),
    charged: bool(),
  }),
  /** Stripe's Customer Portal opened (step 23.2): from where, and whether a payment was failing. */
  billing_portal_opened: event("plan", "server", false, {
    from: oneOf(PORTAL_SOURCES),
    past_due: bool(),
  }),
} satisfies Record<string, EventDef>;

export type EventName = keyof typeof EVENTS;
export type EventProps<E extends EventName> = z.input<z.ZodObject<(typeof EVENTS)[E]["props"]>>;
export type ClientEventName = {
  [E in EventName]: (typeof EVENTS)[E]["from"] extends "server" ? never : E;
}[EventName];

/** Events whose props may carry the scrubbed text of an error. */
export const SCRUBBED_TEXT_EVENTS: readonly EventName[] = ["client_error"];

// Checked once when the module loads: a field not built from `field`, or the
// error text in another event, stops the app from starting instead of leaking.
for (const [name, def] of Object.entries(EVENTS) as [EventName, EventDef][]) {
  for (const [prop, schema] of Object.entries(def.props)) {
    if (!isSafeField(schema)) {
      throw new Error(`analytics: ${name}.${prop} is not built from the catalog's fields`);
    }
    if (isScrubbedTextField(schema) && !SCRUBBED_TEXT_EVENTS.includes(name)) {
      throw new Error(`analytics: ${name}.${prop} may not carry text`);
    }
  }
}

const SCHEMAS = new Map<string, z.ZodType<Record<string, unknown>>>(
  (Object.entries(EVENTS) as [EventName, EventDef][]).map(([name, def]) => [
    name,
    z.strictObject(def.props) as unknown as z.ZodType<Record<string, unknown>>,
  ]),
);

export function isEventName(name: unknown): name is EventName {
  return typeof name === "string" && SCHEMAS.has(name);
}

export type ParsedEvent =
  | { ok: true; event: EventName; props: Record<string, unknown> }
  | { ok: false; reason: "unknownEvent" | "notAllowedHere" | "invalidProps" };

/**
 * Validates one event against the catalog. `origin` is where it came from:
 * the browser may send only client events.
 */
export function parseEvent(
  name: unknown,
  props: unknown,
  origin: "client" | "server",
): ParsedEvent {
  if (!isEventName(name)) return { ok: false, reason: "unknownEvent" };
  const def: EventDef = EVENTS[name];
  if (origin === "client" && def.from === "server") return { ok: false, reason: "notAllowedHere" };
  const parsed = SCHEMAS.get(name)!.safeParse(props ?? {});
  if (!parsed.success) return { ok: false, reason: "invalidProps" };
  return { ok: true, event: name, props: parsed.data };
}

export function eventDefinition(name: EventName): EventDef {
  return EVENTS[name];
}
