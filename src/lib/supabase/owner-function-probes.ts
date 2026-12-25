/**
 * The calls that prove each function rewritten in 37.3 (path B of
 * docs/vic-firem.md, step 3) answers as before: owner-equivalence.test.ts
 * runs every call for every account of the matrix and every x-gradus-space
 * header, once with the current definition and once with the definition
 * from before the rewrite, and compares the rows, the error and, for the
 * functions that write, what they wrote.
 *
 * Test code only: nothing in the application imports it.
 */

/** What the calls may use: the accounts, the seeded rows and the persona. */
export type ProbeContext = {
  A: string;
  B: string;
  /** The persona's own account (null without a session). */
  me: string | null;
  forged: string;
  workerOwn: string;
  /** Worker records: of the "own only" worker and of the "all rights" one in A, and one of B. */
  workers: { own: string; full: string; ofB: string | null };
  /** Ids of the seeded rows of a table whose `column` is `owner` (the plain row and the one naming the worker). */
  ids: (table: string, column: string, owner: string) => string[];
  /** A value of a column of the first seeded row of `owner`. */
  value: (table: string, column: string, owner: string, pick: string) => string | null;
  pathKey: string;
};

export type ProbeCall = {
  sql: string;
  params?: unknown[];
  /** Run as the server after a successful call, before it is rolled back: what the call wrote. */
  after?: string;
};

export type FunctionProbe = {
  /** The function's name (none of them is overloaded). */
  name: string;
  calls: (ctx: ProbeContext) => ProbeCall[];
  /** A trigger function: the calls are statements that fire it. */
  trigger?: string;
  /**
   * "claims": the calls run with the persona's session claims as the owner
   * of the schema (what only the server or a security definer function writes).
   */
  as?: "claims";
};

/** Every space a call can name: A, B, the own one, a forged one, none. */
export function spaces(ctx: ProbeContext): Array<string | null> {
  return [...new Set([ctx.A, ctx.B, ctx.me, ctx.forged, null])];
}

const call = (sql: string, ...params: unknown[]): ProbeCall => ({ sql, params });

/** One call per space, the space as $1 and the rest after it. */
const perSpace =
  (sql: string, ...rest: unknown[]) =>
  (ctx: ProbeContext): ProbeCall[] =>
    spaces(ctx).map((space) => call(sql, space, ...rest));

const firstOf = (ctx: ProbeContext, table: string, column: string) => [
  ...ctx.ids(table, column, ctx.A),
  ...ctx.ids(table, column, ctx.B).slice(0, 1),
];

const SUMMARY = JSON.stringify({ title: "Deal", amount: 10, currency: "CZK", stage: "x" });

/** Rows the call wrote in the transaction (created_at = now()), by space column. */
const wrote = (table: string, columns: string) =>
  `select ${columns} from public.${table} where created_at = now() order by 1, 2`;

export const FUNCTION_PROBES: FunctionProbe[] = [
  // --- membership and access (owner_functions_1) ---------------------------
  {
    name: "has_section_access",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [
          ["contacts", "view"],
          ["finance", "edit"],
          ["settings", "view"],
        ].map(([section, level]) =>
          call(`select public.has_section_access($1, $2, $3) as v`, s, section, level),
        ),
      ),
  },
  {
    name: "has_permission",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [
          ["pipeline", "view"],
          ["pipeline", "update"],
          ["company", "view_all"],
          ["bogus", "x"],
        ].map(([section, action]) =>
          call(`select public.has_permission($1, $2, $3) as v`, s, section, action),
        ),
      ),
  },
  { name: "is_space_member", calls: perSpace(`select public.is_space_member($1) as v`) },
  {
    name: "is_workspace_member",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.A, ctx.workerOwn, ctx.B, null].map((u) =>
          call(`select public.is_workspace_member($1, $2) as v`, s, u),
        ),
      ),
  },
  { name: "member_spaces", calls: () => [call(`select public.member_spaces() as v`)] },
  {
    name: "section_spaces",
    calls: () =>
      [
        ["contacts", "view"],
        ["pipeline", "edit"],
        ["notes", "view"],
      ].map(([s, l]) => call(`select public.section_spaces($1, $2) as v`, s, l)),
  },
  {
    name: "permitted_spaces",
    calls: () =>
      [
        ["pipeline", "view"],
        ["contacts", "delete"],
        ["x", "y"],
      ].map(([s, a]) => call(`select public.permitted_spaces($1, $2) as v`, s, a)),
  },
  { name: "default_space_id", calls: () => [call(`select public.default_space_id() as v`)] },
  { name: "my_spaces", calls: () => [call(`select * from public.my_spaces()`)] },
  { name: "presence_people", calls: () => [call(`select * from public.presence_people()`)] },
  { name: "current_plan", calls: perSpace(`select * from public.current_plan($1)`) },
  { name: "user_today", calls: perSpace(`select public.user_today($1) as v`) },
  { name: "chat_member_token", calls: perSpace(`select public.chat_member_token($1) as v`) },
  { name: "mcp_space_open", calls: perSpace(`select public.mcp_space_open($1) as v`) },
  { name: "worker_seats", calls: perSpace(`select * from public.worker_seats($1)`) },
  { name: "dashboard_context", calls: perSpace(`select public.dashboard_context($1) as v`) },
  {
    name: "tutorial_worker_space",
    calls: () => [call(`select public.tutorial_worker_space() as v`)],
  },
  {
    name: "section_access_request",
    calls: () =>
      ["contacts", "pipeline", "bogus"].map((s) => ({
        sql: `select public.section_access_request($1) as v`,
        params: [s],
        after: wrote("account_notifications", "user_id, space_id, kind"),
      })),
  },

  // --- contacts, deals, crm tasks, calendar, activity, search (owner_functions_2)
  {
    name: "activity_masked",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        ["deal", "invoice", "event"].map((kind) =>
          call(`select public.activity_masked($1, $2, $3::jsonb) as v`, s, kind, SUMMARY),
        ),
      ),
  },
  {
    name: "activity_masked_scope",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.ids("deals", "user_id", ctx.A)[0] ?? null, null].map((object) =>
          call(
            `select public.activity_masked_scope($1, 'deal', $2, $3::jsonb) as v`,
            s,
            object,
            SUMMARY,
          ),
        ),
      ),
  },
  {
    name: "activity_visible_actors",
    calls: perSpace(`select public.activity_visible_actors($1) as v`),
  },
  {
    name: "calendar_event_people",
    calls: (ctx) =>
      firstOf(ctx, "calendar_events", "user_id").map((id) =>
        call(`select * from public.calendar_event_people($1)`, id),
      ),
  },
  {
    name: "calendar_meeting_create",
    calls: (ctx) =>
      spaces(ctx).map((s) => ({
        sql: `select public.calendar_meeting_create($1, 'Meeting', now() + interval '1 day',
                now() + interval '25 hours', $2::uuid[], null) is not null as v`,
        params: [s, [ctx.workerOwn]],
        after: wrote("calendar_events", "user_id, actor_id, calendar_owner_id"),
      })),
  },
  { name: "calendar_my_shares", calls: perSpace(`select * from public.calendar_my_shares($1)`) },
  {
    name: "contact_email_lookups_enqueue",
    calls: (ctx) =>
      spaces(ctx).map((s) => ({
        sql: `select queued, skipped, limited from public.contact_email_lookups_enqueue($1, $2::uuid[], 'manual')`,
        params: [s, ctx.ids("contacts", "user_id", ctx.A)],
        after: wrote("contact_email_lookups", "user_id, requested_by"),
      })),
  },
  {
    name: "contact_email_lookups_scope_own",
    trigger: "contact_email_lookups",
    // Only the server and contact_email_lookups_enqueue() write the table.
    as: "claims",
    calls: (ctx) =>
      [ctx.A, ctx.B].flatMap((space) =>
        ctx.ids("contacts", "user_id", space).map((contact) =>
          call(
            `insert into public.contact_email_lookups (user_id, contact_id, batch_id, origin, website, host)
             values ($1, $2, gen_random_uuid(), 'manual', 'x.cz', 'x.cz') returning user_id, contact_id`,
            space,
            contact,
          ),
        ),
      ),
  },
  {
    name: "contact_table_entries_scope_guard",
    trigger: "contact_table_entries",
    // Entries move only through move_contact() (security definer).
    as: "claims",
    calls: (ctx) =>
      firstOf(ctx, "contact_table_entries", "user_id").map((id) =>
        call(
          `update public.contact_table_entries set table_id = table_id, answers = '{}'::jsonb
           where id = $1 returning id`,
          id,
        ),
      ),
  },
  {
    name: "contacts_assign",
    calls: (ctx) =>
      spaces(ctx).map((s) => ({
        sql: `select public.contacts_assign($1, $2::uuid[], $3::uuid[]) as v`,
        params: [s, ctx.ids("contacts", "user_id", ctx.A), [ctx.workerOwn]],
        after: wrote("contact_assignees", "user_id, assignee_id, assigned_by"),
      })),
  },
  {
    name: "contacts_assign_next",
    calls: (ctx) =>
      spaces(ctx).map((s) =>
        call(
          `select public.contacts_assign_next($1, $2, $3, 1) as v`,
          s,
          ctx.workerOwn,
          ctx.ids("contact_tables", "user_id", ctx.A)[0] ?? null,
        ),
      ),
  },
  {
    name: "contacts_import",
    calls: (ctx) =>
      spaces(ctx).map((s) => ({
        sql: `select public.contacts_import($1, '[{"first_name":"Jan","company_name":"Firma"}]'::jsonb,
                null, null, null) is not null as v`,
        params: [s],
        after: wrote("contacts", "user_id, owner_id, created_by"),
      })),
  },
  {
    name: "contacts_owner_guard",
    trigger: "contacts",
    calls: (ctx) => [
      ...[ctx.A, ctx.B].map((space) =>
        call(
          `insert into public.contacts (user_id, first_name) values ($1, 'Probe')
           returning user_id, owner_id`,
          space,
        ),
      ),
      ...firstOf(ctx, "contacts", "user_id").flatMap((id) =>
        [ctx.workerOwn, ctx.A].map((owner) =>
          call(
            `update public.contacts set owner_id = $2 where id = $1 returning id, owner_id`,
            id,
            owner,
          ),
        ),
      ),
    ],
  },
  {
    name: "contacts_pick",
    calls: perSpace(`select * from public.contacts_pick($1, null, null, null, false, 5)`),
  },
  {
    name: "contacts_set_owner",
    calls: (ctx) =>
      spaces(ctx).map((s) =>
        call(
          `select public.contacts_set_owner($1, $2::uuid[], $3) as v`,
          s,
          ctx.ids("contacts", "user_id", ctx.A),
          ctx.A,
        ),
      ),
  },
  {
    name: "contacts_unassign",
    calls: (ctx) =>
      spaces(ctx).map((s) =>
        call(
          `select public.contacts_unassign($1, $2::uuid[], $3::uuid[]) as v`,
          s,
          ctx.ids("contacts", "user_id", ctx.A),
          [ctx.workerOwn],
        ),
      ),
  },
  {
    name: "crm_task_editable",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.ids("deals", "user_id", ctx.A)[0] ?? null, null].map((deal) =>
          call(
            `select public.crm_task_editable($1, $2, $3) as v`,
            s,
            deal,
            deal ? null : (ctx.ids("contacts", "user_id", ctx.A)[0] ?? null),
          ),
        ),
      ),
  },
  {
    name: "crm_task_target_visible",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.ids("deals", "user_id", ctx.A)[1] ?? null, null].map((deal) =>
          call(
            `select public.crm_task_target_visible($1, $2, $3) as v`,
            s,
            deal,
            deal ? null : (ctx.ids("contacts", "user_id", ctx.A)[0] ?? null),
          ),
        ),
      ),
  },
  {
    name: "crm_tasks_permission_guard",
    trigger: "crm_tasks",
    calls: (ctx) =>
      firstOf(ctx, "crm_tasks", "user_id").flatMap((id) =>
        [ctx.A, ctx.workerOwn].map((assignee) =>
          call(
            `update public.crm_tasks set assignee_id = $2 where id = $1 returning id, assignee_id`,
            id,
            assignee,
          ),
        ),
      ),
  },
  {
    name: "deal_entry_writable",
    calls: (ctx) =>
      firstOf(ctx, "deals", "user_id").map((id) =>
        call(`select public.deal_entry_writable($1) as v`, id),
      ),
  },
  {
    name: "deal_set_assignees",
    calls: (ctx) =>
      firstOf(ctx, "deals", "user_id").map((id) =>
        call(`select * from public.deal_set_assignees($1, $2::uuid[])`, id, [ctx.A]),
      ),
  },
  {
    name: "deals_permission_guard",
    trigger: "deals",
    calls: (ctx) =>
      firstOf(ctx, "deals", "user_id").flatMap((id) => [
        call(`update public.deals set title = 'Probe' where id = $1 returning id, title`, id),
        call(`update public.deals set value = 7 where id = $1 returning id, value`, id),
      ]),
  },
  {
    name: "scope_deal_visible",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.workerOwn, null].map((assignee) =>
          call(
            `select public.scope_deal_visible($1, $2, $3, null) as v`,
            ctx.ids("deals", "user_id", ctx.A)[1] ?? null,
            s,
            assignee,
          ),
        ),
      ),
  },
  {
    name: "trash_may_delete",
    calls: (ctx) => [
      ...firstOf(ctx, "deals", "user_id").map((id) =>
        call(`select public.trash_may_delete('deal', $1) as v`, id),
      ),
      ...firstOf(ctx, "contacts", "user_id").map((id) =>
        call(`select public.trash_may_delete('contact', $1) as v`, id),
      ),
    ],
  },
  {
    name: "search_matches",
    calls: () =>
      ["contact", "deal", "worker", "milestone", "task"].map((kind) =>
        call(`select id from public.search_matches($1, 'probe', null, null, 5) order by id`, kind),
      ),
  },
  {
    name: "meetings_daily",
    calls: (ctx) =>
      [null, ctx.workerOwn, ctx.A].map((actor) =>
        call(
          `select * from public.meetings_daily(current_date - 400, current_date + 1, 'UTC', $1)`,
          actor,
        ),
      ),
  },
  {
    name: "prospecting_daily_seconds",
    calls: (ctx) =>
      [null, ctx.workerOwn, ctx.A].map((actor) =>
        call(
          `select * from public.prospecting_daily_seconds(current_date - 400, current_date + 1, 'UTC', $1)`,
          actor,
        ),
      ),
  },

  // --- milestones, tasks, notes context, game, tutorial (owner_functions_3) -
  {
    name: "milestone_can_edit",
    calls: (ctx) =>
      firstOf(ctx, "milestones", "user_id").map((id) =>
        call(`select public.milestone_can_edit($1) as v`, id),
      ),
  },
  {
    name: "milestone_my_role",
    calls: (ctx) =>
      firstOf(ctx, "milestones", "user_id").map((id) =>
        call(`select * from public.milestone_my_role($1)`, id),
      ),
  },
  {
    name: "milestone_share_remove",
    calls: (ctx) =>
      firstOf(ctx, "milestones", "user_id").map((id) => ({
        sql: `select public.milestone_share_remove($1, null) is null as v`,
        params: [id],
        after: `select id, company_access from public.milestones where updated_at = now() order by 1`,
      })),
  },
  {
    name: "milestone_share_set",
    calls: (ctx) =>
      firstOf(ctx, "milestones", "user_id").map((id) => ({
        sql: `select public.milestone_share_set($1, 'member', $2, 'viewer') is not null as v`,
        params: [id, ctx.workerOwn],
        after: wrote("milestone_shares", "milestone_id, user_id"),
      })),
  },
  {
    name: "move_task",
    calls: (ctx) =>
      firstOf(ctx, "tasks", "user_id").map((id) =>
        call(`select public.move_task($1, null, 0) is not null as v`, id),
      ),
  },
  {
    name: "task_comment_resolve",
    calls: (ctx) =>
      firstOf(ctx, "task_comments", "space_id").map((id) =>
        call(`select public.task_comment_resolve($1, true) is not null as v`, id),
      ),
  },
  {
    name: "task_dependency_remove",
    calls: (ctx) =>
      firstOf(ctx, "task_dependencies", "space_id").map((id) =>
        call(`select public.task_dependency_remove($1) as v`, id),
      ),
  },
  {
    name: "task_editable",
    calls: (ctx) => [
      ...firstOf(ctx, "tasks", "user_id").map((id) =>
        call(`select public.task_editable('milestone', $1) as v`, id),
      ),
      ...firstOf(ctx, "crm_tasks", "user_id").map((id) =>
        call(`select public.task_editable('crm', $1) as v`, id),
      ),
      ...firstOf(ctx, "worker_tasks", "owner_id").map((id) =>
        call(`select public.task_editable('owner', $1) as v`, id),
      ),
    ],
  },
  {
    name: "tasks_assignee_guard",
    trigger: "tasks",
    calls: (ctx) =>
      firstOf(ctx, "tasks", "user_id").flatMap((id) => [
        call(`update public.tasks set title = 'Probe' where id = $1 returning id, title`, id),
        call(`update public.tasks set description = 'd' where id = $1 returning id`, id),
      ]),
  },
  {
    name: "jarvis_notes",
    calls: perSpace(`select id, role from public.jarvis_notes('x', 100, $1) order by id`),
  },
  {
    name: "award_xp",
    calls: (ctx) =>
      [
        ["task_completed", ctx.ids("tasks", "user_id", ctx.A)[0] ?? null],
        ["deal_won", ctx.ids("deals", "user_id", ctx.A)[0] ?? null],
        ["contact_generated", null],
        ["daily_login", null],
      ].map(([reason, ref]) => ({
        sql: `select v - 'streak' - 'freeze_available' as v from public.award_xp($1, $2) v`,
        params: [reason, ref],
        after: wrote("xp_events", "user_id, kind"),
      })),
  },
  {
    name: "choose_path",
    calls: (ctx) => [
      {
        sql: `select public.choose_path($1) as v`,
        params: [ctx.pathKey],
        after: wrote("milestones", "user_id, template_id"),
      },
    ],
  },
  {
    name: "evaluate_achievements",
    calls: () => [call(`select public.evaluate_achievements() as v`)],
  },
  { name: "feedback_status", calls: () => [call(`select public.feedback_status() as v`)] },
  { name: "game_state", calls: () => [call(`select public.game_state() as v`)] },
  { name: "industry_insights", calls: () => [call(`select public.industry_insights() as v`)] },
  {
    name: "theme_available",
    calls: () =>
      ["gradus", "midnight", "light"].map((t) => call(`select public.theme_available($1) as v`, t)),
  },
  {
    name: "tutorial_delete_demo",
    calls: () => [call(`select public.tutorial_delete_demo() as v`)],
  },
  {
    name: "tutorial_seed_demo",
    calls: () => [
      {
        sql: `select v - 'seeded_at' - 'contacts' - 'deal' - 'milestone' - 'note' as v
              from public.tutorial_seed_demo($1::jsonb) v`,
        params: [
          JSON.stringify({
            contacts: [{ first_name: "Eva" }],
            milestone: { title: "Start", tasks: [{ title: "First", children: ["Sub"] }] },
          }),
        ],
        after: `select 'contacts' as t, user_id from public.contacts where created_at = now()
                union all select 'milestones', user_id from public.milestones where created_at = now()
                union all select 'tasks', user_id from public.tasks where created_at = now()
                order by 1, 2`,
      },
    ],
  },

  // --- company, workers, rewards, chat (owner_functions_4) ------------------
  {
    name: "company_can_edit_worker",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.full, ctx.workers.ofB].map((w) =>
        call(`select public.company_can_edit_worker($1) as v`, w),
      ),
  },
  { name: "company_groups", calls: () => [call(`select * from public.company_groups()`)] },
  {
    name: "company_mcp_clients",
    calls: () => [call(`select * from public.company_mcp_clients()`)],
  },
  {
    name: "company_remove_worker",
    calls: (ctx) =>
      [null, ctx.A].map((assignee) => ({
        sql: `select * from public.company_remove_worker($1, $2)`,
        params: [ctx.workers.own, assignee],
        after: `select id, status from public.workers where updated_at = now() order by 1`,
      })),
  },
  {
    name: "company_visible_worker_ids_in",
    calls: perSpace(`select v from public.company_visible_worker_ids_in($1) v order by 1`),
  },
  {
    name: "company_worker_impact",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.ofB].map((w) =>
        call(`select * from public.company_worker_impact($1)`, w),
      ),
  },
  {
    name: "record_worker_payment",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.ofB].map((w) => ({
        sql: `select owner_id, worker_id, amount from public.record_worker_payment($1, 100, null, null)`,
        params: [w],
        after: wrote("worker_payments", "owner_id, worker_id"),
      })),
  },
  {
    name: "replace_reward_rules",
    calls: () => [
      {
        sql: `select public.replace_reward_rules('[{"name":"Probe","rule":{}}]'::jsonb) as v`,
        after: wrote("reward_rules", "owner_id, name"),
      },
    ],
  },
  {
    name: "reward_can_manage",
    calls: (ctx) =>
      spaces(ctx).flatMap((s) =>
        [ctx.workers.own, ctx.workers.full, s].map((w) =>
          call(`select public.reward_can_manage($1, $2) as v`, s, w),
        ),
      ),
  },
  {
    name: "reward_history",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.full].map((w) =>
        call(`select public.reward_history($1, 30) as v`, w),
      ),
  },
  { name: "reward_manager_in", calls: perSpace(`select public.reward_manager_in($1) as v`) },
  {
    name: "reward_set_price",
    calls: (ctx) =>
      [
        ["task", ctx.ids("tasks", "user_id", ctx.A)[0] ?? null],
        ["deal", ctx.ids("deals", "user_id", ctx.A)[1] ?? null],
        ["crm_task", ctx.ids("crm_tasks", "user_id", ctx.A)[1] ?? null],
        ["task", ctx.ids("tasks", "user_id", ctx.B)[0] ?? null],
      ].map(([kind, id]) =>
        call(`select public.reward_set_price($1, $2, 10, 'CZK', null) is null as v`, kind, id),
      ),
  },
  {
    name: "section_access_approve",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.ofB].map((w) => ({
        sql: `select public.section_access_approve($1, 'contacts') as v`,
        params: [w],
        after: `select owner_id, section, action from public.worker_permission_grants
                where updated_at = now() order by 1, 2, 3`,
      })),
  },
  {
    name: "settle_idle_work_sessions",
    calls: () => [call(`select public.settle_idle_work_sessions() as v`)],
  },
  {
    name: "work_seconds_for_day",
    calls: (ctx) =>
      [ctx.workers.own, ctx.workers.ofB].map((w) =>
        call(
          `select public.work_seconds_for_day($1, (now() - interval '10 minutes')::date, 'UTC') as v`,
          w,
        ),
      ),
  },
  {
    name: "worker_document_object_access",
    calls: (ctx) =>
      [false, true].flatMap((write) =>
        [
          [ctx.A, ctx.workers.own],
          [ctx.B, ctx.workers.ofB],
        ].map(([owner, worker]) =>
          call(
            `select public.worker_document_object_access($1, $2) as v`,
            `${owner}/${worker}/${ctx.forged}`,
            write,
          ),
        ),
      ),
  },
  {
    name: "worker_invite_respond_code",
    calls: (ctx) =>
      [ctx.A, ctx.B].map((owner) =>
        call(
          `select public.worker_invite_respond_code($1, false) as v`,
          ctx.value("worker_invites", "owner_id", owner, "code") ?? "none",
        ),
      ),
  },
  {
    name: "worker_month_stats",
    calls: () => [
      call(
        `select * from public.worker_month_stats(date_trunc('month', current_date)::date, 'UTC') order by 1`,
      ),
    ],
  },
  {
    name: "worker_tasks_guard",
    trigger: "worker_tasks",
    calls: (ctx) =>
      firstOf(ctx, "worker_tasks", "owner_id").flatMap((id) => [
        call(`update public.worker_tasks set title = 'Probe' where id = $1 returning id`, id),
        call(`update public.worker_tasks set status = status where id = $1 returning id`, id),
      ]),
  },
  {
    name: "chat_messages_guard",
    trigger: "chat_messages",
    calls: (ctx) =>
      firstOf(ctx, "chat_messages", "owner_id").map((id) =>
        call(
          `update public.chat_messages set deleted_at = now() where id = $1 returning id, body`,
          id,
        ),
      ),
  },
  {
    name: "chat_set_muted_all",
    calls: (ctx) =>
      firstOf(ctx, "chat_channels", "owner_id").map((id) => ({
        sql: `select public.chat_set_muted_all($1, true) is null as v`,
        params: [id],
        after: `select id, muted_all from public.chat_channels where muted_all order by 1`,
      })),
  },
];
