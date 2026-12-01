-- =============================================================================
-- Review of phase 32 (K32): the data scope of 32.1 everywhere a worker reaches
-- records past the row policies.
--   * trash_may_delete(): Grady's and the connected apps' delete (trash_record)
--     and its undo run as the database; a worker with "delete" could trash a
--     contact of a table they do not see or a deal of a stage they do not see
--     by its id. Now the same scope as the delete policies of 32.1.
--   * activity_feed(): the company's timeline named contacts and deals the
--     worker does not see (other tables, other stages, with "only their own"
--     deals someone else's). The title, stage and amount of such a row are
--     left out, like a section without the right (activity_masked_scope()).
--   * search_matches(): ranked and cut the best hits before the row policies
--     of global_search() dropped those out of sight, so a worker with some
--     tables or stages (or only their own deals) could find nothing although
--     their own records matched. Now only records in sight are ranked.
-- Additive: functions replaced with the same signatures, one function added.
-- =============================================================================

-- Loads pg_trgm in this session, so its threshold below is a known parameter.
select extensions.similarity('', '');

-- -----------------------------------------------------------------------------
-- 1. Delete into the trash only within the scope
-- -----------------------------------------------------------------------------

create or replace function public.trash_may_delete(_kind text, _id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _space uuid;
  _assignee uuid;
  _stage uuid;
  _created_by uuid;
begin
  if _uid is null then
    return false;
  end if;
  if _kind = 'deal' then
    select d.user_id, d.assignee_id, d.stage_id into _space, _assignee, _stage
    from public.deals d where d.id = _id;
    return _space is not null and (
      _space = _uid
      or (
        _space = any (public.permitted_spaces('pipeline', 'delete'))
        and (
          _assignee = _uid
          or public.is_deal_assignee(_id)
          or _space = any (public.permitted_spaces('pipeline', 'view_all'))
        )
        -- 32.1: only a deal of a stage they see.
        and (
          not (_space = any (public.scope_stage_spaces()))
          or _stage = any (public.scope_stages())
        )
      )
    );
  elsif _kind = 'contact' then
    select c.user_id, c.created_by into _space, _created_by
    from public.contacts c where c.id = _id;
    return _space is not null and (
      _space = _uid
      or (
        _space = any (public.permitted_spaces('contacts', 'delete'))
        -- 32.1: only a contact in the tables they see (or on a deal they see).
        and (
          not (_space = any (public.scope_contact_spaces()))
          or public.contact_in_scope(_id, _created_by, public.scope_contact_tables())
        )
      )
    );
  end if;
  return false;
end;
$$;
revoke execute on function public.trash_may_delete(text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The timeline names only contacts and deals in sight
-- -----------------------------------------------------------------------------

/**
 * A summary as the caller may read it (activity_masked) and, for a contact or
 * a deal out of the caller's scope (32.1), without its title, stage, table and
 * amount. The owner reads everything. A record that is gone counts as out of
 * sight only for a worker whose sight is narrowed.
 */
create or replace function public.activity_masked_scope(
  _space uuid,
  _kind text,
  _object uuid,
  _summary jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _out jsonb := public.activity_masked(_space, _kind, _summary);
  _hide boolean := false;
  _created_by uuid;
  _deal public.deals;
begin
  if auth.uid() is null or _space = auth.uid() or _object is null then
    return _out;
  end if;
  if _kind = 'contact' and _space = any (public.scope_contact_spaces()) then
    select c.created_by into _created_by from public.contacts c where c.id = _object;
    _hide := not public.contact_in_scope(_object, _created_by, public.scope_contact_tables());
  elsif _kind = 'deal'
    and (
      _space = any (public.scope_stage_spaces())
      or not public.has_permission(_space, 'pipeline', 'view_all')
    )
  then
    select * into _deal from public.deals d where d.id = _object;
    _hide := _deal.id is null
      or not public.scope_deal_visible(_deal.id, _deal.user_id, _deal.assignee_id, _deal.stage_id);
  end if;
  if _hide then
    _out := _out - 'title' - 'customer' - 'stage' - 'from' - 'table' - 'amount' - 'currency';
  end if;
  return _out;
end;
$$;
revoke execute on function public.activity_masked_scope(uuid, text, uuid, jsonb) from public, anon, authenticated;

create or replace function public.activity_feed(
  _space uuid,
  _from timestamptz,
  _until timestamptz,
  _actors uuid[] default null,
  _kinds text[] default null,
  _before timestamptz default null,
  _limit integer default 50
)
returns table (
  id uuid,
  actor_id uuid,
  via text,
  verb text,
  object_kind text,
  object_id uuid,
  summary jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _visible uuid[] := public.activity_visible_actors(_space);
begin
  if auth.uid() is null or (_visible is not null and cardinality(_visible) = 0) then
    return;
  end if;
  return query
    select a.id, a.actor_id, a.via, a.verb, a.object_kind, a.object_id,
      public.activity_masked_scope(_space, a.object_kind, a.object_id, a.summary), a.created_at
    from public.activity_log a
    where a.space_id = _space
      and a.created_at >= _from
      and a.created_at < _until
      and (_before is null or a.created_at < _before)
      and (_visible is null or a.actor_id = any (_visible))
      and (_actors is null or a.actor_id = any (_actors))
      and (_kinds is null or a.object_kind = any (_kinds))
    order by a.created_at desc, a.id desc
    limit greatest(1, least(coalesce(_limit, 50), 200));
end;
$$;
revoke execute on function public.activity_feed(uuid, timestamptz, timestamptz, uuid[], text[], timestamptz, integer) from public, anon;
grant execute on function public.activity_feed(uuid, timestamptz, timestamptz, uuid[], text[], timestamptz, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Search ranks only what the worker sees
--    Body as in 20261104090000_search_fine_rights.sql, plus the scope of 32.1
--    on contacts and the deal's visibility (all / their own, stages).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.search_matches(_kind text, _q text, _phones text[], _amount_digits text, _limit integer)
 RETURNS TABLE(id uuid, rank real)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "pg_trgm.word_similarity_threshold" TO '0.45'
AS $function$
#variable_conflict use_column
declare
  _uid uuid := public.current_workspace_id();
  -- Postgres cannot hide a column per row: without "see amounts" a worker
  -- does not find deals by their value either.
  _amounts boolean := public.has_permission(_uid, 'pipeline', 'see_amounts');
  _text boolean := length(coalesce(_q, '')) >= 2;
  _lim integer := least(greatest(coalesce(_limit, 6), 1), 50);
  -- 32.1: a worker ranks only the records in their sight, before the cut.
  _owner boolean := _uid = auth.uid();
  _scoped boolean := not (_uid = auth.uid()) and _uid = any (public.scope_contact_spaces());
  _tables uuid[] := public.scope_contact_tables();
begin
  if _uid is null then
    return;
  end if;
  _phones := coalesce(_phones, '{}');

  -- _uid is the workspace; a worker only finds what their sections let them see.
  if not coalesce(case _kind
    when 'contact' then public.has_section_access(_uid, 'contacts', 'view')
                        or public.has_section_access(_uid, 'cold_calling', 'view')
    when 'deal' then public.has_section_access(_uid, 'pipeline', 'view')
    when 'milestone' then public.has_section_access(_uid, 'milestones', 'view')
    when 'task' then public.has_section_access(_uid, 'milestones', 'view')
    when 'event' then public.has_section_access(_uid, 'calendar', 'view')
    when 'transaction' then public.has_permission(_uid, 'finance', 'view')
    when 'invoice' then public.has_permission(_uid, 'invoices', 'view')
    when 'worker' then _uid = auth.uid()
    else false
  end, false) then
    return;
  end if;

  if _kind = 'contact' then
    return query
    with hits as (
      select c.id,
        public.search_rank(
          _q,
          coalesce(nullif(c.company_name, ''), concat_ws(' ', c.first_name, c.last_name)),
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        ) as r,
        c.updated_at
      from public.contacts c
      where _text
        and c.user_id = _uid
        and (
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        )
      union all
      select c.id, 2.2::real, c.updated_at
      from unnest(_phones) as p(pattern)
      join public.contacts c on c.phone_normalized like p.pattern
      where c.user_id = _uid
    )
    select h.id, max(h.r)::real
    from hits h
    join public.contacts sc on sc.id = h.id
    where sc.deleted_at is null
      and (not _scoped or public.contact_in_scope(sc.id, sc.created_by, _tables))
    group by h.id
    order by max(h.r) desc, max(h.updated_at) desc
    limit _lim;

  elsif _kind = 'deal' then
    return query
    with contact_ids as (
      select c.id
      from public.contacts c
      where _text
        and c.user_id = _uid
        and (
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        )
    ),
    hits as (
      select d.id, public.search_rank(_q, d.title, public.search_doc(d.title)) as r, d.updated_at
      from public.deals d
      where _text
        and d.user_id = _uid
        and (
          public.search_doc(d.title) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(d.title)
        )
      union all
      select d.id, 1.4::real, d.updated_at
      from public.deals d
      where d.user_id = _uid and d.contact_id in (select ci.id from contact_ids ci)
      union all
      select d.id, (case when trunc(d.value)::text = _amount_digits then 2.4 else 1 end)::real, d.updated_at
      from public.deals d
      where _amount_digits is not null
        and _amounts
        and d.user_id = _uid
        and d.value is not null
        and (
          trunc(d.value)::text = _amount_digits
          or (length(_amount_digits) >= 3 and trunc(d.value)::text like _amount_digits || '%')
        )
    )
    select h.id, max(h.r)::real
    from hits h
    join public.deals sd on sd.id = h.id
    where sd.deleted_at is null
      and (_owner or public.scope_deal_visible(sd.id, sd.user_id, sd.assignee_id, sd.stage_id))
    group by h.id
    order by max(h.r) desc, max(h.updated_at) desc
    limit _lim;

  elsif not _text then
    return;

  elsif _kind = 'milestone' then
    return query
    select m.id, public.search_rank(_q, m.title, public.search_doc(m.title, m.description)) as r
    from public.milestones m
    where m.user_id = _uid
      and (
        public.search_doc(m.title, m.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(m.title, m.description)
      )
    order by r desc, m.updated_at desc
    limit _lim;

  elsif _kind = 'task' then
    return query
    select t.id, public.search_rank(_q, t.title, public.search_doc(t.title, t.description)) as r
    from public.tasks t
    where t.user_id = _uid
      and (
        public.search_doc(t.title, t.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(t.title, t.description)
      )
    order by r desc, t.updated_at desc
    limit _lim;

  elsif _kind = 'event' then
    return query
    select ev.id, public.search_rank(_q, ev.title, public.search_doc(ev.title, ev.description)) as r
    from public.calendar_events ev
    where ev.user_id = _uid
      and (
        public.search_doc(ev.title, ev.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(ev.title, ev.description)
      )
    order by r desc, ev.updated_at desc
    limit _lim;

  elsif _kind = 'transaction' then
    return query
    select tr.id, public.search_rank(_q, tr.description, public.search_doc(tr.description)) as r
    from public.transactions tr
    where tr.user_id = _uid
      and (
        public.search_doc(tr.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(tr.description)
      )
    order by r desc, tr.updated_at desc
    limit _lim;

  elsif _kind = 'invoice' then
    return query
    select i.id, public.search_rank(_q, i.number, public.search_doc(i.number, i.customer_name)) as r
    from public.invoices i
    where i.user_id = _uid
      and (
        public.search_doc(i.number, i.customer_name) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(i.number, i.customer_name)
      )
    order by r desc, i.updated_at desc
    limit _lim;

  elsif _kind = 'worker' then
    return query
    select w.id, public.search_rank(_q, w.name, public.search_doc(w.name, w.job_title)) as r
    from public.workers w
    where w.owner_id = _uid
      and (
        public.search_doc(w.name, w.job_title) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(w.name, w.job_title)
      )
    order by r desc, w.updated_at desc
    limit _lim;
  end if;
end;
$function$
;

-- The search of a client stays as it was granted.
revoke execute on function public.search_matches(text, text, text[], text, integer) from public, anon;
grant execute on function public.search_matches(text, text, text[], text, integer) to authenticated, service_role;
