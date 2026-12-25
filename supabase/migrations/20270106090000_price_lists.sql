-- =============================================================================
-- 36.3 Price lists: what a business sells and for how much, kept next to the
-- deals (Pipeline → Price lists) so offers are built from them.
--   * price_lists: a named list in one currency (any ISO 4217 code), a note,
--     the owner's order and an archive flag (archived = hidden, never lost)
--   * price_list_items: name, description, unit (ks, hod, m², km, den or the
--     owner's own text), unit price WITHOUT VAT, VAT rate in % (null = the
--     company is no VAT payer, or the rate is not set), code, order, archive
--   * the right "price_lists": view (on for every worker without a row) and
--     update; the owner always has both
--   * Row level security by the row's space (permitted_spaces), read-only
--     after the trial like the rest of the space
-- Additive only.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The right
-- -----------------------------------------------------------------------------

create or replace function public.permission_catalog()
returns table (section text, action text, kind text)
language sql
immutable
set search_path = ''
as $$
  select * from (values
    ('milestones', 'view', 'view'),
    ('milestones', 'update', 'write'),
    ('contacts', 'view', 'view'),
    ('contacts', 'create', 'write'),
    ('contacts', 'update', 'write'),
    ('contacts', 'delete', 'write'),
    ('contacts', 'export', 'read'),
    ('contacts', 'generate', 'write'),
    ('pipeline', 'view', 'view'),
    ('pipeline', 'view_all', 'view'),
    ('pipeline', 'see_amounts', 'view'),
    ('pipeline', 'create', 'write'),
    ('pipeline', 'update', 'write'),
    ('pipeline', 'change_stage', 'write'),
    ('pipeline', 'change_amount', 'write'),
    ('pipeline', 'delete', 'write'),
    ('price_lists', 'view', 'view'),
    ('price_lists', 'update', 'write'),
    ('tasks', 'view', 'view'),
    ('tasks', 'view_all', 'view'),
    ('tasks', 'create', 'write'),
    ('tasks', 'update', 'write'),
    ('tasks', 'assign_others', 'write'),
    ('tasks', 'delete', 'write'),
    ('cold_calling', 'view', 'view'),
    ('cold_calling', 'call', 'write'),
    ('cold_calling', 'view_others_stats', 'read'),
    ('cold_calling', 'schedule_others', 'write'),
    ('calendar', 'view', 'view'),
    ('calendar', 'view_all', 'view'),
    ('calendar', 'create', 'write'),
    ('calendar', 'update', 'write'),
    ('scheduler', 'view', 'view'),
    ('scheduler', 'own', 'write'),
    ('finance', 'view', 'view'),
    ('finance', 'summaries', 'view'),
    ('finance', 'write', 'write'),
    ('invoices', 'view', 'view'),
    ('invoices', 'issue', 'write'),
    ('company', 'view', 'view'),
    ('company', 'view_all', 'read'),
    ('company', 'update', 'write'),
    ('company', 'rewards', 'write'),
    ('integrations', 'view', 'view'),
    ('integrations', 'mcp', 'read')
  ) as c (section, action, kind);
$$;

-- Every worker has their own tasks, their branch of Company, may read the
-- price lists and connect an app (MCP) until the owner switches it off.
create or replace function public.permission_default(_section text, _action text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (_action = 'view' and _section in ('tasks', 'company', 'price_lists'))
    or (_section = 'integrations' and _action in ('view', 'mcp'));
$$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

create table public.price_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  currency text not null default 'CZK' check (currency ~ '^[A-Z]{3}$'),
  note text check (note is null or char_length(note) <= 2000),
  position integer not null default 0 check (position between 0 and 100000),
  archived_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index price_lists_space_idx on public.price_lists (user_id, position);

create table public.price_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  price_list_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  description text check (description is null or char_length(description) <= 1000),
  unit text not null default 'ks' check (char_length(btrim(unit)) between 1 and 20),
  unit_price numeric(14, 4) not null default 0 check (unit_price >= 0 and unit_price < 1000000000000),
  vat_rate numeric(5, 2) check (vat_rate is null or (vat_rate >= 0 and vat_rate <= 100)),
  code text check (code is null or char_length(code) <= 40),
  position integer not null default 0 check (position between 0 and 1000000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint price_list_items_list_fkey foreign key (price_list_id, user_id)
    references public.price_lists (id, user_id) on delete cascade
);
create index price_list_items_list_idx on public.price_list_items (price_list_id, position);
create index price_list_items_space_idx on public.price_list_items (user_id);

create trigger set_updated_at before update on public.price_lists
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.price_list_items
  for each row execute function public.set_updated_at();

create trigger price_lists_writable
  before insert or update or delete on public.price_lists
  for each row execute function public.enforce_workspace_writable('user_id');
create trigger price_list_items_writable
  before insert or update or delete on public.price_list_items
  for each row execute function public.enforce_workspace_writable('user_id');

-- -----------------------------------------------------------------------------
-- 3. Guards: tidy text, fixed owner, sensible amounts of rows
-- -----------------------------------------------------------------------------

create or replace function public.price_lists_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.note := nullif(btrim(new.note), '');
  if tg_op = 'INSERT' then
    if public.is_client_request() then
      new.created_by := auth.uid();
      new.created_at := now();
    end if;
    if (select count(*) from public.price_lists where user_id = new.user_id) >= 200 then
      raise exception 'price_lists_limit' using errcode = 'check_violation';
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if new.user_id <> old.user_id then
      raise exception 'price_list_fixed' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.price_lists_guard() from public, anon;
create trigger price_lists_guard
  before insert or update on public.price_lists
  for each row execute function public.price_lists_guard();

create or replace function public.price_list_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.unit := btrim(new.unit);
  new.description := nullif(btrim(new.description), '');
  new.code := nullif(btrim(new.code), '');
  if tg_op = 'INSERT' then
    new.created_at := now();
    if (select count(*) from public.price_list_items where price_list_id = new.price_list_id) >= 5000 then
      raise exception 'price_list_items_limit' using errcode = 'check_violation';
    end if;
  else
    new.created_at := old.created_at;
    if new.user_id <> old.user_id then
      raise exception 'price_list_item_fixed' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.price_list_items_guard() from public, anon;
create trigger price_list_items_guard
  before insert or update on public.price_list_items
  for each row execute function public.price_list_items_guard();

-- -----------------------------------------------------------------------------
-- 4. Row level security: by the row's space, with the fine right
-- -----------------------------------------------------------------------------

do $$
declare
  _table text;
begin
  foreach _table in array array['price_lists', 'price_list_items'] loop
    execute format('alter table public.%I enable row level security', _table);
    execute format(
      'create policy %I on public.%I for select to authenticated using (
         (select auth.uid()) = user_id
         or user_id = any ((select public.permitted_spaces(''price_lists'', ''view''))::uuid[]))',
      _table || '_select', _table
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (
         (select auth.uid()) = user_id
         or user_id = any ((select public.permitted_spaces(''price_lists'', ''update''))::uuid[]))',
      _table || '_insert', _table
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (
         (select auth.uid()) = user_id
         or user_id = any ((select public.permitted_spaces(''price_lists'', ''update''))::uuid[]))
       with check (
         (select auth.uid()) = user_id
         or user_id = any ((select public.permitted_spaces(''price_lists'', ''update''))::uuid[]))',
      _table || '_update', _table
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (
         (select auth.uid()) = user_id
         or user_id = any ((select public.permitted_spaces(''price_lists'', ''update''))::uuid[]))',
      _table || '_delete', _table
    );
    execute format('revoke all on public.%I from anon', _table);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. The events of price lists (counts and choices only)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('price_list_opened', 'pipeline', true),
  ('price_list_created', 'pipeline', true),
  ('price_list_updated', 'pipeline', true),
  ('price_list_deleted', 'pipeline', true),
  ('price_items_added', 'pipeline', true),
  ('price_item_changed', 'pipeline', true),
  ('price_item_removed', 'pipeline', true),
  ('price_list_exported', 'pipeline', true)
on conflict (event) do nothing;
