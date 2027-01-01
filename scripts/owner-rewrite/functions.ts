/**
 * What 37.3 (path B of docs/vic-firem.md, step 3) did with each function that
 * reads auth.uid(), for the list in docs/vic-firem-seznam.md
 * (scripts/owner-rewrite.ts). `kept` / `person` = the classifier still sees
 * a space next to auth.uid() there, but it is the person (the owner of a
 * note, whose calendar it is, who cares for a contact); the owner equivalence
 * test requires the reason. A function of the list without a note is "aktér,
 * beze změny".
 *
 * The rewritten functions are in supabase/migrations/*_owner_functions_*.sql
 * and owner-equivalence.test.ts compares each of them with its old definition
 * (calls in src/lib/supabase/owner-function-probes.ts).
 */

export type FunctionNote = {
  note: string;
  /** Left unchanged: what looks like a space next to auth.uid() is the person. */
  kept?: boolean;
  /** Rewritten, but a comparison the classifier counts as the space stays: why it is the person. */
  person?: string;
};

const owner = (what: string) => `vlastník přes is_space_owner(${what})`;

export const FUNCTION_NOTES: Record<string, FunctionNote> = {
  // --- rewritten: membership and access (owner_functions_1)
  has_section_access: { note: owner("_owner") },
  has_permission: { note: owner("_owner") },
  is_space_member: { note: owner("_space") },
  is_workspace_member: { note: owner("_owner") },
  member_spaces: { note: "vlastní prostory = owned_spaces()" },
  section_spaces: { note: "vlastní prostory = owned_spaces()" },
  permitted_spaces: { note: "vlastní prostory = owned_spaces()" },
  default_space_id: { note: "bez aktivní firmy první z owned_spaces()" },
  my_spaces: { note: "vlastní firmy = profily z owned_spaces()" },
  presence_people: { note: "vlastní prostory = owned_spaces()" },
  current_plan: { note: owner("_user_id") },
  user_today: { note: owner("_user_id") },
  chat_member_token: { note: owner("_owner") },
  mcp_space_open: { note: owner("_space") },
  worker_seats: { note: owner("_owner") },
  dashboard_context: { note: owner("_space") },
  tutorial_worker_space: { note: owner("_space") },
  section_access_request: { note: owner("_space") },
  current_workspace_id: {
    note: "přihlášený; vlastnictví jde přes is_space_member() a default_space_id(), beze změny",
  },
  owned_spaces: {
    note: "pomocník 37.1, od 38.1 vlastní účet + firmy přes členství owner",
    person: "pomocník: vlastní účet je vždy vlastní prostor",
  },
  is_space_owner: {
    note: "pomocník 37.1, od 38.1 vlastní účet + firmy přes členství owner",
    person: "pomocník: vlastní účet je vždy vlastní prostor",
  },
  // --- 38.1: added companies (20270115090000_company_spaces.sql)
  space_can_create: {
    note: "38.1: kolik vlastních firem účet má a smí mít",
    person: "zakládá osoba: její vlastní prostor a firmy, které založila",
  },
  space_archive: {
    note: "38.1: archivace přidané firmy přes členství owner",
    person: "vlastní prostor účtu (auth.uid()) archivovat nejde",
  },

  // --- rewritten: contacts, deals, crm tasks, calendar, activity, search (2)
  activity_masked: { note: owner("_space") },
  activity_masked_scope: { note: owner("_space") },
  activity_visible_actors: { note: owner("_space") },
  calendar_event_people: {
    note: `${owner("e.user_id")}; čí je kalendář a autor zůstávají auth.uid()`,
  },
  calendar_meeting_create: { note: owner("_space") },
  calendar_my_shares: { note: owner("_space") },
  contact_email_lookups_enqueue: { note: owner("_space") },
  contact_email_lookups_scope_own: { note: owner("new.user_id") },
  contact_table_entries_scope_guard: { note: owner("new.user_id") },
  contacts_assign: { note: owner("_space") },
  contacts_assign_next: { note: owner("_space") },
  contacts_import: {
    note: `${owner("_space")}; kdo kontakt vede, zůstává auth.uid()`,
    person: "_owner = kdo kontakt vede (osoba)",
  },
  contacts_owner_guard: { note: `${owner("new.user_id")}; kdo kontakt vede, zůstává auth.uid()` },
  contacts_pick: { note: owner("_space") },
  contacts_set_owner: { note: owner("_space") },
  contacts_unassign: { note: owner("_space") },
  crm_task_editable: { note: owner("_owner") },
  crm_task_target_visible: { note: owner("_owner") },
  crm_tasks_permission_guard: { note: owner("new.user_id") },
  deal_entry_writable: { note: owner("d.user_id") },
  deal_set_assignees: { note: owner("_space") },
  deals_permission_guard: { note: owner("new.user_id") },
  scope_deal_visible: { note: owner("_space") },
  trash_may_delete: { note: owner("_space") },
  search_matches: {
    note: `${owner("aktivní prostor")} (klasifikátor ho neviděl: proměnná _uid je tu prostor)`,
  },
  meetings_daily: { note: owner("current_workspace_id()") },
  prospecting_daily_seconds: { note: owner("current_workspace_id()") },

  // --- rewritten: milestones, tasks, notes context, game, tutorial (3)
  milestone_can_edit: { note: owner("m.user_id") },
  milestone_my_role: { note: owner("m.user_id") },
  milestone_share_remove: { note: owner("_m.user_id") },
  milestone_share_set: { note: owner("_m.user_id") },
  move_task: { note: owner("_task.user_id") },
  task_comment_resolve: { note: owner("_row.space_id") },
  task_dependency_remove: { note: owner("_row.space_id") },
  task_editable: { note: owner("_space") },
  tasks_assignee_guard: { note: owner("new.user_id") },
  jarvis_notes: {
    note: "milníky propojených poznámek z owned_spaces(); poznámky jsou dál člověka",
  },
  award_xp: {
    note: "hraje se jen ve vlastní aktivní firmě (is_space_owner), záznamy z ní; XP, profil a série člověka",
  },
  choose_path: {
    note: "jen vlastník aktivní firmy, milníky a jazyk z ní; cesta v profilu zůstává účtu do kroku 4",
  },
  evaluate_achievements: { note: owner("current_workspace_id()") },
  feedback_status: { note: "milníkové úkoly z owned_spaces(), zbytek člověk" },
  game_state: { note: "milníky odemykání z owned_spaces(), zbytek člověk" },
  industry_insights: { note: owner("aktivní prostor") },
  theme_available: { note: owner("current_workspace_id()") },
  tutorial_delete_demo: {
    note: "jen vlastník aktivní firmy, maže ukázky v ní; poznámky jsou člověka",
  },
  tutorial_seed_demo: {
    note: "jen vlastník aktivní firmy, zakládá ukázky do ní; poznámky, autor a přiřazení jsou člověka",
  },

  // --- rewritten: company, workers, rewards, chat (4)
  company_can_edit_worker: { note: owner("w.owner_id") },
  company_groups: { note: owner("g.owner_id") },
  company_mcp_clients: { note: "pracovníci vlastních firem (owned_spaces())" },
  company_remove_worker: { note: `${owner("w.owner_id")}, dál firma pracovníka` },
  company_visible_worker_ids_in: { note: owner("_space") },
  company_worker_impact: { note: owner("w.owner_id") },
  record_worker_payment: { note: `${owner("w.owner_id")}, platba do firmy pracovníka` },
  replace_reward_rules: {
    note: "pravidla aktivní firmy, když ji vlastní, jinak první vlastní (dnes vždy vlastní účet)",
  },
  reward_can_manage: { note: owner("_space") },
  reward_history: { note: owner("_space") },
  reward_manager_in: { note: owner("_space") },
  reward_set_price: { note: owner("_space / t.user_id") },
  section_access_approve: { note: `${owner("w.owner_id")}, práva a oznámení do firmy pracovníka` },
  settle_idle_work_sessions: { note: "úseky pracovníků vlastních firem (owned_spaces())" },
  work_seconds_for_day: { note: "úseky pracovníků vlastních firem (owned_spaces())" },
  worker_document_object_access: { note: owner("_row.owner_id") },
  worker_invite_respond_code: { note: owner("_row.owner_id") },
  worker_month_stats: { note: "pracovníci vlastních firem (owned_spaces())" },
  worker_tasks_guard: { note: owner("old.owner_id") },
  chat_messages_guard: { note: `${owner("old.owner_id")}; odesílatel zůstává auth.uid()` },
  chat_set_muted_all: { note: owner("c.owner_id") },

  // --- kept: the classifier sees a space, it is the person
  calendar_share_request_respond: {
    kept: true,
    note: "aktér: kdo sdílí svůj kalendář (calendar_share_upsert(_owner) = osoba)",
  },
  calendar_share_set: { kept: true, note: "aktér: kdo sdílí svůj kalendář" },
  calendar_shared_event_delete: { kept: true, note: "aktér: čí je kalendář (osoba)" },
  calendar_shared_event_save: { kept: true, note: "aktér: čí je kalendář (osoba)" },
  note_access_list: { kept: true, note: "aktér: vlastník poznámky je člověk" },
  note_people: { kept: true, note: "aktér: vlastník poznámky je člověk" },
  note_share_remove: { kept: true, note: "aktér: vlastník poznámky je člověk" },
  note_share_set: { kept: true, note: "aktér: vlastník poznámky je člověk" },
  notes_keep_version: { kept: true, note: "aktér: kdo verzi uložil" },
  create_invoice_from_deal: {
    kept: true,
    note: "aktér: jazyk konceptu z nastavení toho, kdo ho zakládá",
  },
  deal_contacts_mine: {
    kept: true,
    note: "aktér: kdo kontakt vede (owner_id, created_by, jinak účet prostoru), jako contact_is_mine",
  },

  // --- the manual review list of 37.1
  admin_guide_faq_save: { note: "aktér (administrátor), beze změny" },
  admin_invite_accept: { note: "aktér (administrátor), beze změny" },
  admin_invite_claim: { note: "aktér (administrátor), beze změny" },
  admin_partner_payout_set_status: { note: "aktér (administrátor), beze změny" },
  admin_session_touch: { note: "aktér (administrátor), beze změny" },
  calendar_events_share_guard: { note: "aktér: čí je kalendář, beze změny" },
  calendar_people_busy: { note: "aktér: kdo se dívá, beze změny" },
  calendar_share_request_create: { note: "aktér: kdo žádá, beze změny" },
  calendar_visible_people: { note: "aktér: kdo se dívá, beze změny" },
  contact_is_mine: { note: "aktér: kdo kontakt vede, beze změny" },
  crm_tasks_guard: { note: "aktér: autor a kdo dokončil, beze změny" },
  note_collab_save: { note: "aktér: autoři poznámky, beze změny" },
  reward_review: { note: "aktér: kdo schválil, beze změny" },
  stamp_actor: { note: "aktér, beze změny" },
  tasks_before_status_change: { note: "aktér: kdo dokončil, beze změny" },
  trash_restore_record: { note: "aktér: kdo smazal (trash_items.user_id), beze změny" },
  tutorial_delete_worker_demo: { note: "aktér: ukázky pracovníka, beze změny" },
  tutorial_seed_worker_demo: { note: "aktér: ukázky pracovníka, beze změny" },
  username_suggestions: { note: "aktér, beze změny" },
  work_status: { note: "aktér: vlastní záznam pracovníka, beze změny" },
};
