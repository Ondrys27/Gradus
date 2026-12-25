-- =============================================================================
-- 36.4 Offers: a price offer built from the price lists, sent to the client,
-- accepted or declined on a public page, without any AI.
--   * offer_profiles: the look of the offers of a space (one row, the owner's):
--     intro and closing text, validity in days, number prefix, colour, footer,
--     signature, logo on or off. The company's details come from the invoice
--     details (invoice_profiles), the logo from the company logo.
--   * offers: one row per version. A draft is written by the client (RLS by
--     the deal's own rules: who may update the deal makes offers on it);
--     items are copied from the price list, so a later price change never
--     touches an offer. Totals are always computed by the database
--     (offer_totals = computeOfferTotals in src/features/offers/totals.ts).
--     A sent offer never changes: editing it makes version 2 (same number),
--     the old one stays in the history and is superseded once v2 is sent.
--   * Statuses draft | sent | viewed | accepted | declined are stored;
--     "expired" (valid_until passed) and "superseded" are worked out.
--   * Number N-2026-0001 only from offer_assign_number (counter per year),
--     sending only with the right that sends invoices (invoices: issue).
--   * The public page /n/<token>: the token is an HMAC of the offer's id under
--     the server's key; the database keeps only its SHA-256. Viewing and the
--     client's decision go only through the server (service role), limited
--     per visitor (offer_rate_events, only a keyed hash of the address).
--   * The salesperson hears about a view, an acceptance and a refusal
--     (account_notifications offer_viewed | offer_accepted | offer_declined).
-- Additive only: new tables, functions and policies, a new column and a
-- replaced check constraint on account_notifications.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The look of the offers
-- -----------------------------------------------------------------------------

create table public.offer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  intro_text text check (intro_text is null or char_length(intro_text) <= 4000),
  closing_text text check (closing_text is null or char_length(closing_text) <= 4000),
  valid_days smallint not null default 14 check (valid_days between 1 and 365),
  number_prefix text not null default 'N-' check (number_prefix ~ '^[A-Za-z0-9-]{0,10}$'),
  accent_color text not null default '#3B5BDB' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  footer_text text check (footer_text is null or char_length(footer_text) <= 500),
  show_logo boolean not null default true,
  signature_name text check (signature_name is null or char_length(signature_name) <= 120),
  signature_title text check (signature_title is null or char_length(signature_title) <= 120),
  signature_phone text check (signature_phone is null or signature_phone ~ '^\+[1-9][0-9]{6,14}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.offer_profiles is
  'The look of the offers of a space (the owner''s account). Written by the owner only.';

alter table public.offer_profiles enable row level security;
-- Who makes offers in the space (pipeline) reads the look to draw them.
create policy offer_profiles_select on public.offer_profiles
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or user_id = any ((select public.permitted_spaces('pipeline', 'view'))::uuid[])
  );
create policy offer_profiles_insert_owner on public.offer_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy offer_profiles_update_owner on public.offer_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.offer_profiles from anon;
grant select, insert, update on public.offer_profiles to authenticated;
revoke delete, truncate, references, trigger on public.offer_profiles from authenticated;

create or replace function public.offer_profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  new.accent_color := upper(new.accent_color);
  new.intro_text := nullif(btrim(new.intro_text), '');
  new.closing_text := nullif(btrim(new.closing_text), '');
  new.footer_text := nullif(btrim(new.footer_text), '');
  new.signature_name := nullif(btrim(new.signature_name), '');
  new.signature_title := nullif(btrim(new.signature_title), '');
  return new;
end;
$$;
revoke execute on function public.offer_profiles_guard() from public, anon, authenticated;
create trigger offer_profiles_guard
  before insert or update on public.offer_profiles
  for each row execute function public.offer_profiles_guard();
create trigger offer_profiles_writable
  before insert or update or delete on public.offer_profiles
  for each row execute function public.enforce_workspace_writable('user_id');

-- -----------------------------------------------------------------------------
-- 2. Items and totals
-- -----------------------------------------------------------------------------

/**
 * The rows of an offer: up to 200, each an item or the heading of a group
 * ("Etapa 1"). An item: name, description, quantity (3 decimals), unit, unit
 * price without VAT (2 decimals, never negative: discounts are explicit), VAT
 * rate, a discount in percent or as an amount, optional (the client ticks it)
 * and selected, and where it came from (price list, item, list price, code).
 */
create or replace function public.offer_items_valid(_items jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(_items) = 'array'
    and jsonb_array_length(_items) <= 200
    and not exists (
      select 1
      from jsonb_array_elements(_items) e
      where case
        when jsonb_typeof(e) <> 'object' then true
        when coalesce(jsonb_typeof(e -> 'id'), '') <> 'string'
          or coalesce(jsonb_typeof(e -> 'name'), '') <> 'string'
          or char_length(e ->> 'id') not between 1 and 64
          or char_length(e ->> 'name') > 200 then true
        when e ->> 'kind' = 'group' then false
        when coalesce(e ->> 'kind', '') <> 'item' then true
        when coalesce(jsonb_typeof(e -> 'unit'), '') <> 'string'
          or coalesce(jsonb_typeof(e -> 'quantity'), '') <> 'number'
          or coalesce(jsonb_typeof(e -> 'unit_price'), '') <> 'number'
          or coalesce(jsonb_typeof(e -> 'vat_rate'), '') <> 'number'
          or coalesce(jsonb_typeof(e -> 'optional'), '') <> 'boolean'
          or coalesce(jsonb_typeof(e -> 'selected'), '') <> 'boolean'
          or coalesce(jsonb_typeof(e -> 'description'), 'null') not in ('null', 'string')
          or coalesce(jsonb_typeof(e -> 'discount'), 'null') not in ('null', 'object')
          or coalesce(jsonb_typeof(e -> 'source'), 'null') not in ('null', 'object') then true
        when char_length(e ->> 'unit') > 20
          or char_length(coalesce(e ->> 'description', '')) > 1000
          or (e ->> 'quantity')::numeric < 0
          or (e ->> 'quantity')::numeric > 1000000
          or round((e ->> 'quantity')::numeric, 3) <> (e ->> 'quantity')::numeric
          or (e ->> 'unit_price')::numeric < 0
          or (e ->> 'unit_price')::numeric > 1000000000
          or round((e ->> 'unit_price')::numeric, 2) <> (e ->> 'unit_price')::numeric
          or (e ->> 'vat_rate')::numeric < 0
          or (e ->> 'vat_rate')::numeric > 100
          or round((e ->> 'vat_rate')::numeric, 2) <> (e ->> 'vat_rate')::numeric then true
        when jsonb_typeof(e -> 'discount') = 'object' then
          case
            when coalesce(e -> 'discount' ->> 'type', '') not in ('percent', 'amount')
              or coalesce(jsonb_typeof(e -> 'discount' -> 'value'), '') <> 'number' then true
            else (e -> 'discount' ->> 'value')::numeric < 0
              or round((e -> 'discount' ->> 'value')::numeric, 2) <> (e -> 'discount' ->> 'value')::numeric
              or (e -> 'discount' ->> 'type' = 'percent' and (e -> 'discount' ->> 'value')::numeric > 100)
              or (e -> 'discount' ->> 'value')::numeric > 1000000000000
          end
        when jsonb_typeof(e -> 'source') = 'object' then
          coalesce(jsonb_typeof(e -> 'source' -> 'item_id'), '') <> 'string'
          or char_length(e -> 'source' ->> 'item_id') > 64
          or char_length(coalesce(e -> 'source' ->> 'price_list_id', '')) > 64
          or char_length(coalesce(e -> 'source' ->> 'code', '')) > 40
          or coalesce(jsonb_typeof(e -> 'source' -> 'price'), 'number') <> 'number'
        else false
      end
    ), false);
$$;
grant execute on function public.offer_items_valid(jsonb) to authenticated, service_role;

/**
 * The totals of an offer, in money with two decimals (numeric, so halves
 * round away from zero exactly like computeOfferTotals in TypeScript):
 *   line = round(quantity × price, 2) − its discount (percent of the line,
 *   rounded, or an amount up to the line); only items that are not optional
 *   or are selected count. Per VAT rate (one rate 0 without VAT): the lines'
 *   sum. The offer's discount (percent of the sum, rounded, or an amount up to
 *   the sum) is shared among the rates by their sums, rounded down, the rest
 *   to the rate with the largest sum (the higher rate on a tie). VAT =
 *   round((sum − its share) × rate / 100, 2) per rate.
 */
create or replace function public.offer_totals(
  _items jsonb,
  _vat_mode text,
  _discount_kind text,
  _discount_value numeric
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  _rates numeric[] := '{}';
  _nets numeric[] := '{}';
  _e jsonb;
  _base numeric;
  _disc numeric;
  _rate numeric;
  _i integer;
  _n numeric := 0;
  _d numeric := 0;
  _last integer;
  _shared numeric := 0;
  _share numeric;
  _vat numeric;
  _vat_total numeric := 0;
  _lines jsonb := '[]'::jsonb;
begin
  for _e in select value from jsonb_array_elements(coalesce(_items, '[]'::jsonb)) loop
    continue when coalesce(_e ->> 'kind', 'item') <> 'item';
    continue when coalesce((_e ->> 'optional')::boolean, false)
      and not coalesce((_e ->> 'selected')::boolean, false);
    _base := round(coalesce((_e ->> 'quantity')::numeric, 0) * coalesce((_e ->> 'unit_price')::numeric, 0), 2);
    _disc := 0;
    if jsonb_typeof(_e -> 'discount') = 'object' then
      if _e -> 'discount' ->> 'type' = 'percent' then
        _disc := round(_base * least(greatest((_e -> 'discount' ->> 'value')::numeric, 0), 100) / 100, 2);
      elsif _e -> 'discount' ->> 'type' = 'amount' then
        _disc := least(greatest((_e -> 'discount' ->> 'value')::numeric, 0), _base);
      end if;
    end if;
    _rate := case when _vat_mode = 'vat' then coalesce((_e ->> 'vat_rate')::numeric, 0) else 0 end;
    _i := array_position(_rates, _rate);
    if _i is null then
      _rates := _rates || _rate;
      _nets := _nets || (_base - _disc);
    else
      _nets[_i] := _nets[_i] + (_base - _disc);
    end if;
    _n := _n + _base - _disc;
  end loop;

  if _discount_kind = 'percent' then
    _d := round(_n * least(greatest(coalesce(_discount_value, 0), 0), 100) / 100, 2);
  elsif _discount_kind = 'amount' then
    _d := least(greatest(coalesce(_discount_value, 0), 0), _n);
  end if;

  -- The rate that takes the rest of the shared discount: the largest sum, then the higher rate.
  for _i in 1 .. coalesce(array_length(_rates, 1), 0) loop
    if _last is null or _nets[_i] > _nets[_last] or (_nets[_i] = _nets[_last] and _rates[_i] > _rates[_last]) then
      _last := _i;
    end if;
  end loop;
  for _i in 1 .. coalesce(array_length(_rates, 1), 0) loop
    continue when _i = _last;
    _share := case when _n > 0 then floor(_d * _nets[_i] * 100 / _n) / 100 else 0 end;
    _shared := _shared + _share;
    _nets[_i] := _nets[_i] - _share;
  end loop;
  if _last is not null then
    _nets[_last] := _nets[_last] - (_d - _shared);
  end if;

  for _i in 1 .. coalesce(array_length(_rates, 1), 0) loop
    _vat := round(_nets[_i] * _rates[_i] / 100, 2);
    _vat_total := _vat_total + _vat;
    _lines := _lines || jsonb_build_object('rate', _rates[_i], 'base', _nets[_i], 'vat', _vat);
  end loop;

  return jsonb_build_object(
    'items_total', _n,
    'discount', _d,
    'subtotal', _n - _d,
    'vat_total', _vat_total,
    'total', _n - _d + _vat_total,
    'vat_lines', _lines
  );
end;
$$;
grant execute on function public.offer_totals(jsonb, text, text, numeric) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Offers
-- -----------------------------------------------------------------------------

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  deal_id uuid not null,
  contact_id uuid references public.contacts (id) on delete set null,
  -- The first version's id; every version of one offer shares it and its number.
  root_id uuid,
  version integer not null default 1 check (version between 1 and 1000),
  number text check (number is null or char_length(number) <= 40),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'viewed', 'accepted', 'declined')),
  title text not null default '' check (char_length(title) <= 200),
  currency text not null default 'CZK' check (currency ~ '^[A-Z]{3}$'),
  locale text not null default 'cs' check (locale in ('cs', 'en')),
  customer jsonb not null default '{}'::jsonb check (jsonb_typeof(customer) = 'object'),
  items jsonb not null default '[]'::jsonb check (public.offer_items_valid(items)),
  discount_kind text check (discount_kind is null or discount_kind in ('percent', 'amount')),
  discount_value numeric(14, 2) check (
    discount_value is null
    or (discount_value >= 0 and (discount_kind <> 'percent' or discount_value <= 100))
  ),
  vat_mode text not null default 'none' check (vat_mode in ('none', 'vat')),
  items_total numeric(16, 2) not null default 0,
  discount_total numeric(16, 2) not null default 0,
  subtotal numeric(16, 2) not null default 0,
  vat_total numeric(16, 2) not null default 0,
  total numeric(16, 2) not null default 0,
  -- The company, the texts, the colour and the signature: refreshed while a
  -- draft is saved, frozen once the offer is sent.
  snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(snapshot) = 'object'),
  valid_until date,
  public_token_hash text check (public_token_hash is null or public_token_hash ~ '^[0-9a-f]{64}$'),
  sent_at timestamptz,
  last_sent_at timestamptz,
  viewed_at timestamptz,
  view_count integer not null default 0,
  decided_at timestamptz,
  decision_name text check (decision_name is null or char_length(decision_name) <= 120),
  decision_message text check (decision_message is null or char_length(decision_message) <= 2000),
  superseded_by uuid references public.offers (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint offers_deal_fkey foreign key (deal_id, user_id)
    references public.deals (id, user_id) on delete cascade
);
comment on table public.offers is
  'Price offers of a deal, one row per version. Drafts written by the client; sending, viewing and the client''s decision only through the database functions.';
create index offers_deal_idx on public.offers (deal_id, created_at desc);
create index offers_space_idx on public.offers (user_id, updated_at desc);
create index offers_root_idx on public.offers (root_id, version);
create unique index offers_token_idx on public.offers (public_token_hash) where public_token_hash is not null;

create trigger set_updated_at before update on public.offers
  for each row execute function public.set_updated_at();
create trigger offers_writable
  before insert or update or delete on public.offers
  for each row execute function public.enforce_workspace_writable('user_id');

create table public.offer_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  year integer not null check (year between 2000 and 2999),
  last_number integer not null default 0 check (last_number >= 0),
  primary key (user_id, year)
);
alter table public.offer_counters enable row level security;
revoke all on public.offer_counters from anon, authenticated;

create table public.offer_rate_events (
  id bigint generated always as identity primary key,
  client_hash text not null check (client_hash ~ '^[0-9a-f]{16,64}$'),
  kind text not null check (kind in ('view', 'decide', 'pdf')),
  created_at timestamptz not null default now()
);
create index offer_rate_events_idx on public.offer_rate_events (client_hash, kind, created_at);
alter table public.offer_rate_events enable row level security;
revoke all on public.offer_rate_events from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. What an offer prints of the company: details from the invoices, the look
--    from offer_profiles, the logo from the company logo. Internal.
-- -----------------------------------------------------------------------------

create or replace function public.offer_snapshot(_space uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'supplier', coalesce(
      (select jsonb_strip_nulls(jsonb_build_object(
          'name', ip.name,
          'company_reg_no', ip.company_reg_no,
          'vat_no', ip.vat_no,
          'vat_payer', ip.vat_payer,
          'street', ip.street,
          'city', ip.city,
          'postal_code', ip.postal_code,
          'country', ip.country,
          'email', ip.email,
          'phone', ip.phone))
       from public.invoice_profiles ip where ip.user_id = _space),
      (select jsonb_strip_nulls(jsonb_build_object(
          'name', coalesce(nullif(btrim(p.company_name), ''), nullif(btrim(p.display_name), ''))))
       from public.profiles p where p.id = _space),
      '{}'::jsonb),
    'intro', op.intro_text,
    'closing', op.closing_text,
    'footer', op.footer_text,
    'accent', coalesce(op.accent_color, '#3B5BDB'),
    'valid_days', coalesce(op.valid_days, 14),
    'signature', jsonb_strip_nulls(jsonb_build_object(
      'name', op.signature_name,
      'title', op.signature_title,
      'phone', op.signature_phone)),
    'logo_url', case when coalesce(op.show_logo, true)
      then (select nullif(p.company_logo_url, '') from public.profiles p where p.id = _space) end
  ))
  from (select 1) one
  left join public.offer_profiles op on op.user_id = _space
  where auth.uid() is null or public.contact_person_ok(_space, auth.uid());
$$;
-- The guard runs as the caller; a stranger's space gives nothing.
revoke execute on function public.offer_snapshot(uuid) from public, anon;
grant execute on function public.offer_snapshot(uuid) to authenticated;

/** Today in the time zone of the space's owner (validity, the number's year). */
create or replace function public.offer_space_today(_space uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
    (select s.timezone from public.user_settings s where s.user_id = _space),
    'Europe/Prague'))::date;
$$;
revoke execute on function public.offer_space_today(uuid) from public, anon;
grant execute on function public.offer_space_today(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. The guard: what the client may write, totals always from the database
-- -----------------------------------------------------------------------------

/** Whether the deal and the contact of an offer are of its space. Internal. */
create or replace function public.offer_refs_ok(_space uuid, _deal uuid, _contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (auth.uid() is null or public.contact_person_ok(_space, auth.uid()))
    and exists (select 1 from public.deals d where d.id = _deal and d.user_id = _space)
    and (_contact is null
      or exists (select 1 from public.contacts c where c.id = _contact and c.user_id = _space));
$$;
revoke execute on function public.offer_refs_ok(uuid, uuid, uuid) from public, anon;
grant execute on function public.offer_refs_ok(uuid, uuid, uuid) to authenticated;

/** How many offers a deal has (its limit), whatever the caller sees. Internal. */
create or replace function public.offer_count(_deal uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.offers o
  where o.deal_id = _deal and (auth.uid() is null or public.deal_entry_visible(_deal));
$$;
revoke execute on function public.offer_count(uuid) from public, anon;
grant execute on function public.offer_count(uuid) to authenticated;

-- Not SECURITY DEFINER: is_client_request() tells the app's writes by the
-- caller's role. What the guard must read past RLS goes through the helpers.
create or replace function public.offers_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _totals jsonb;
  _profile_days integer;
begin
  if tg_op = 'INSERT' then
    new.root_id := coalesce(new.root_id, new.id);
    if public.is_client_request() then
      new.root_id := new.id;
      new.version := 1;
      new.number := null;
      new.status := 'draft';
      new.public_token_hash := null;
      new.sent_at := null;
      new.last_sent_at := null;
      new.viewed_at := null;
      new.view_count := 0;
      new.decided_at := null;
      new.decision_name := null;
      new.decision_message := null;
      new.superseded_by := null;
      new.created_by := auth.uid();
      new.created_at := now();
    end if;
    if public.offer_count(new.deal_id) >= 500 then
      raise exception 'offers_limit' using errcode = 'check_violation';
    end if;
  else
    if public.is_client_request() then
      if old.status <> 'draft' then
        raise exception 'offer_sent' using errcode = 'check_violation';
      end if;
      new.status := old.status;
      new.number := old.number;
      new.public_token_hash := old.public_token_hash;
      new.sent_at := old.sent_at;
      new.last_sent_at := old.last_sent_at;
      new.viewed_at := old.viewed_at;
      new.view_count := old.view_count;
      new.decided_at := old.decided_at;
      new.decision_name := old.decision_name;
      new.decision_message := old.decision_message;
      new.superseded_by := old.superseded_by;
    end if;
    new.user_id := old.user_id;
    new.deal_id := old.deal_id;
    new.root_id := old.root_id;
    new.version := old.version;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  -- The deal and the contact only of the same space.
  if not public.offer_refs_ok(new.user_id, new.deal_id, new.contact_id) then
    raise exception 'offer_refs_mismatch' using errcode = 'check_violation';
  end if;

  new.title := btrim(regexp_replace(coalesce(new.title, ''), '\s+', ' ', 'g'));
  new.decision_name := nullif(btrim(new.decision_name), '');
  new.decision_message := nullif(btrim(new.decision_message), '');
  if new.discount_kind is null or coalesce(new.discount_value, 0) = 0 then
    new.discount_kind := null;
    new.discount_value := null;
  end if;

  -- A draft prints the company as it is now; a sent offer keeps what it was sent with.
  if new.status = 'draft' then
    new.snapshot := coalesce(public.offer_snapshot(new.user_id), '{}'::jsonb);
    new.vat_mode := case when coalesce((new.snapshot -> 'supplier' ->> 'vat_payer')::boolean, false)
      then 'vat' else 'none' end;
    if new.valid_until is null then
      _profile_days := coalesce((new.snapshot ->> 'valid_days')::integer, 14);
      new.valid_until := public.offer_space_today(new.user_id) + _profile_days;
    end if;
  elsif tg_op = 'UPDATE' then
    new.snapshot := old.snapshot;
    new.vat_mode := old.vat_mode;
  end if;

  _totals := public.offer_totals(new.items, new.vat_mode, new.discount_kind, new.discount_value);
  new.items_total := (_totals ->> 'items_total')::numeric;
  new.discount_total := (_totals ->> 'discount')::numeric;
  new.subtotal := (_totals ->> 'subtotal')::numeric;
  new.vat_total := (_totals ->> 'vat_total')::numeric;
  new.total := (_totals ->> 'total')::numeric;
  return new;
end;
$$;
revoke execute on function public.offers_guard() from public, anon, authenticated;
create trigger offers_guard
  before insert or update on public.offers
  for each row execute function public.offers_guard();

-- -----------------------------------------------------------------------------
-- 6. Row level security: the deal's own rules
-- -----------------------------------------------------------------------------

alter table public.offers enable row level security;

create policy offers_select on public.offers
  for select to authenticated
  using (public.deal_entry_visible(deal_id));
create policy offers_insert on public.offers
  for insert to authenticated
  with check (public.deal_entry_writable(deal_id));
create policy offers_update on public.offers
  for update to authenticated
  using (public.deal_entry_writable(deal_id))
  with check (public.deal_entry_writable(deal_id));
-- Only a draft is ever deleted from the app; a sent offer is history.
create policy offers_delete on public.offers
  for delete to authenticated
  using (status = 'draft' and public.deal_entry_writable(deal_id));

revoke all on public.offers from anon, authenticated;
grant select (
  id, user_id, deal_id, contact_id, root_id, version, number, status, title, currency, locale,
  customer, items, discount_kind, discount_value, vat_mode, items_total, discount_total,
  subtotal, vat_total, total, snapshot, valid_until, sent_at, last_sent_at, viewed_at,
  view_count, decided_at, decision_name, decision_message, superseded_by, created_by,
  created_at, updated_at
) on public.offers to authenticated;
grant insert (
  id, user_id, deal_id, contact_id, title, currency, locale, customer, items,
  discount_kind, discount_value, valid_until
) on public.offers to authenticated;
grant update (
  contact_id, title, currency, locale, customer, items, discount_kind, discount_value, valid_until
) on public.offers to authenticated;
grant delete on public.offers to authenticated;
grant all on public.offers to service_role;

-- -----------------------------------------------------------------------------
-- 7. Number, a new version, sending (the signed-in user)
-- -----------------------------------------------------------------------------

/** Who may send offers of a space: may update the deal and send invoices. Internal. */
create or replace function public.offer_require_sender(_offer public.offers)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if not public.deal_entry_writable(_offer.deal_id) then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  if not public.has_permission(_offer.user_id, 'invoices', 'issue') then
    raise exception 'section_access_denied' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke execute on function public.offer_require_sender(public.offers) from public, anon, authenticated;

/**
 * The number of an offer, made once (prefix + year + "-" + order, e.g.
 * N-2026-0001) under the lock of the year's counter; every version keeps it.
 */
create or replace function public.offer_assign_number(_offer uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.offers;
  _root public.offers;
  _year integer;
  _next integer;
  _prefix text;
  _number text;
begin
  select * into _row from public.offers where id = _offer for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  perform public.offer_require_sender(_row);
  if _row.number is not null then
    return _row.number;
  end if;
  if _row.root_id <> _row.id then
    select * into _root from public.offers where id = _row.root_id;
    if _root.number is not null then
      update public.offers set number = _root.number where id = _row.id;
      return _root.number;
    end if;
  end if;
  _year := extract(year from public.offer_space_today(_row.user_id))::integer;
  insert into public.offer_counters (user_id, year, last_number)
  values (_row.user_id, _year, 1)
  on conflict (user_id, year) do update set last_number = public.offer_counters.last_number + 1
  returning last_number into _next;
  select coalesce(op.number_prefix, 'N-') into _prefix
  from (select 1) one left join public.offer_profiles op on op.user_id = _row.user_id;
  _number := coalesce(_prefix, 'N-') || _year::text || '-' || lpad(_next::text, 4, '0');
  update public.offers set number = _number where root_id = _row.root_id;
  return _number;
end;
$$;
revoke execute on function public.offer_assign_number(uuid) from public, anon;
grant execute on function public.offer_assign_number(uuid) to authenticated;

/**
 * Sent by e-mail (the server calls it as the user after the e-mail left):
 * a draft becomes sent, its company frozen, its validity at least from
 * today, the link's hash stored; the older versions still waiting for the
 * client are superseded. Sending again only stamps the time.
 */
create or replace function public.offer_mark_sent(_offer uuid, _token_hash text)
returns public.offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.offers;
  _today date;
begin
  select * into _row from public.offers where id = _offer for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  perform public.offer_require_sender(_row);
  if _row.status in ('accepted', 'declined') then
    raise exception 'offer_decided' using errcode = 'check_violation';
  end if;
  if _row.superseded_by is not null then
    raise exception 'offer_superseded' using errcode = 'check_violation';
  end if;
  if _row.number is null then
    raise exception 'offer_no_number' using errcode = 'check_violation';
  end if;
  if _token_hash is null or _token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token' using errcode = 'check_violation';
  end if;
  _today := public.offer_space_today(_row.user_id);
  update public.offers
  set status = case when status = 'draft' then 'sent' else status end,
      public_token_hash = _token_hash,
      sent_at = coalesce(sent_at, now()),
      last_sent_at = now(),
      valid_until = case
        when valid_until is null or valid_until < _today
          then _today + coalesce((snapshot ->> 'valid_days')::integer, 14)
        else valid_until end
  where id = _row.id
  returning * into _row;
  update public.offers
  set superseded_by = _row.id
  where root_id = _row.root_id and id <> _row.id and version < _row.version
    and status in ('sent', 'viewed') and superseded_by is null;
  return _row;
end;
$$;
revoke execute on function public.offer_mark_sent(uuid, text) from public, anon;
grant execute on function public.offer_mark_sent(uuid, text) to authenticated;

/**
 * Changing a sent offer: a new draft version with the same items, the same
 * number and one more version; the sent one stays as it is. An existing
 * draft of the offer is returned instead of a second one.
 */
create or replace function public.offer_new_version(_offer uuid)
returns public.offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.offers;
  _draft public.offers;
  _version integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  select * into _row from public.offers where id = _offer;
  if not found or not public.deal_entry_writable(_row.deal_id) then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('offer-versions:' || _row.root_id::text, 0));
  select * into _draft from public.offers
  where root_id = _row.root_id and status = 'draft'
  order by version desc limit 1;
  if found then
    return _draft;
  end if;
  select max(version) + 1 into _version from public.offers where root_id = _row.root_id;
  insert into public.offers (
    user_id, deal_id, contact_id, root_id, version, number, status, title, currency, locale,
    customer, items, discount_kind, discount_value, valid_until, created_by
  ) values (
    _row.user_id, _row.deal_id, _row.contact_id, _row.root_id, _version, _row.number, 'draft',
    _row.title, _row.currency, _row.locale, _row.customer, _row.items, _row.discount_kind,
    _row.discount_value, null, auth.uid()
  )
  returning * into _draft;
  return _draft;
end;
$$;
revoke execute on function public.offer_new_version(uuid) from public, anon;
grant execute on function public.offer_new_version(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. The public page (the server only, by the hash of the link's token)
-- -----------------------------------------------------------------------------

/** How often a visitor did something in the last hour; the attempt is counted. */
create or replace function public.offer_rate_take(_client text, _kind text, _limit integer)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.offer_rate_events r
      where r.client_hash = _client and r.kind = _kind
        and r.created_at > now() - interval '1 hour') >= _limit then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.offer_rate_events (client_hash, kind) values (_client, _kind);
  -- Old attempts say nothing any more; now and then they go.
  if random() < 0.02 then
    delete from public.offer_rate_events where created_at < now() - interval '2 days';
  end if;
end;
$$;
revoke execute on function public.offer_rate_take(text, text, integer) from public, anon, authenticated;

/** The salesperson of an offer (who made it) and the people on the deal hear about it. Internal. */
create or replace function public.offer_notify(_row public.offers, _kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _person uuid;
begin
  if exists (select 1 from public.deals d where d.id = _row.deal_id and d.is_demo) then
    return;
  end if;
  for _person in
    select distinct p from (
      select _row.created_by as p
      union all
      select a.assignee_id from public.deal_assignees a where a.deal_id = _row.deal_id
    ) people
    where p is not null
  loop
    continue when not public.contact_person_ok(_row.user_id, _person);
    insert into public.account_notifications (user_id, kind, space_id, deal_id, offer_id)
    values (_person, _kind, _row.user_id, _row.deal_id, _row.id);
  end loop;
end;
$$;
revoke execute on function public.offer_notify(public.offers, text) from public, anon, authenticated;

/** The client opened the page: the first view marks the offer viewed and tells the salesperson. */
create or replace function public.offer_public_view(_token_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.offers;
  _first boolean;
begin
  select * into _row from public.offers
  where public_token_hash = _token_hash and status <> 'draft' for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  _first := _row.status = 'sent' and _row.superseded_by is null;
  update public.offers
  set viewed_at = coalesce(viewed_at, now()),
      view_count = least(view_count + 1, 1000000),
      status = case when _first then 'viewed' else status end
  where id = _row.id
  returning * into _row;
  if _first then
    perform public.offer_notify(_row, 'offer_viewed');
  end if;
  return _row.status;
end;
$$;
revoke execute on function public.offer_public_view(text) from public, anon, authenticated;

/**
 * The client's answer, once: accepted (with the optional items they ticked)
 * or declined, with an optional name and message. Only while the offer
 * waits: not decided, not superseded by a newer version, still valid.
 */
create or replace function public.offer_public_decide(
  _token_hash text,
  _accept boolean,
  _selected text[],
  _name text,
  _message text
)
returns public.offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.offers;
  _items jsonb;
begin
  select * into _row from public.offers
  where public_token_hash = _token_hash and status <> 'draft' for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'no_data_found';
  end if;
  if _row.status in ('accepted', 'declined') then
    raise exception 'offer_decided' using errcode = 'check_violation';
  end if;
  if _row.superseded_by is not null then
    raise exception 'offer_superseded' using errcode = 'check_violation';
  end if;
  if _row.valid_until is not null and _row.valid_until < public.offer_space_today(_row.user_id) then
    raise exception 'offer_expired' using errcode = 'check_violation';
  end if;
  _items := _row.items;
  if _accept then
    select coalesce(jsonb_agg(
      case when e ->> 'kind' = 'item' and coalesce((e ->> 'optional')::boolean, false)
        then jsonb_set(e, '{selected}', to_jsonb(coalesce(e ->> 'id' = any (_selected), false)))
        else e end
      order by ord), '[]'::jsonb)
    into _items
    from jsonb_array_elements(_row.items) with ordinality as t (e, ord);
  end if;
  update public.offers
  set status = case when _accept then 'accepted' else 'declined' end,
      items = _items,
      decided_at = now(),
      decision_name = left(nullif(btrim(_name), ''), 120),
      decision_message = left(nullif(btrim(_message), ''), 2000)
  where id = _row.id
  returning * into _row;
  perform public.offer_notify(_row, case when _accept then 'offer_accepted' else 'offer_declined' end);
  return _row;
end;
$$;
revoke execute on function public.offer_public_decide(text, boolean, text[], text, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. The latest offer of every deal of a space (the badge on the card)
-- -----------------------------------------------------------------------------

create or replace function public.offer_badges(_space uuid)
returns table (
  deal_id uuid,
  offer_id uuid,
  status text,
  valid_until date,
  superseded boolean,
  version integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (o.deal_id)
    o.deal_id, o.id, o.status, o.valid_until, o.superseded_by is not null, o.version
  from public.offers o
  where o.user_id = _space
  order by o.deal_id, o.updated_at desc, o.version desc;
$$;
revoke execute on function public.offer_badges(uuid) from public, anon;
grant execute on function public.offer_badges(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Notifications about offers
-- -----------------------------------------------------------------------------

alter table public.account_notifications add column if not exists offer_id uuid;

alter table public.account_notifications drop constraint account_notifications_kind_check;
alter table public.account_notifications add constraint account_notifications_kind_check
  check (kind in (
    'invite_accepted', 'invite_declined', 'worker_left', 'invite_requested',
    'note_shared', 'notes_transferred',
    'calendar_shared', 'calendar_share_requested', 'calendar_share_approved',
    'calendar_share_declined', 'calendar_invite', 'booking_scheduled',
    'access_requested', 'access_granted',
    'deal_mention',
    'task_assigned', 'task_comment', 'task_mention', 'task_due_changed',
    'task_due_soon', 'task_overdue', 'task_review', 'task_review_resolved',
    'task_unblocked', 'task_blocked',
    'contacts_assigned',
    'offer_viewed', 'offer_accepted', 'offer_declined'
  ));

/** The deal's title and the offer's number, while the account still sees the deal. */
create or replace function public.offer_notification_labels(_ids uuid[])
returns table (id uuid, deal_title text, offer_number text, client_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
    case when d.id is not null and d.deleted_at is null
        and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      then d.title end,
    case when d.id is not null and d.deleted_at is null
        and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      then o.number end,
    case when d.id is not null and d.deleted_at is null
        and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      then coalesce(o.decision_name, o.customer ->> 'name') end
  from public.account_notifications a
  left join public.deals d on d.id = a.deal_id
  left join public.offers o on o.id = a.offer_id
  where a.id = any (_ids[1:50]) and a.user_id = auth.uid()
    and a.kind in ('offer_viewed', 'offer_accepted', 'offer_declined');
$$;
revoke execute on function public.offer_notification_labels(uuid[]) from public, anon;
grant execute on function public.offer_notification_labels(uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 11. Events (counts and choices only)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('offer_created', 'pipeline', true),
  ('offer_updated', 'pipeline', true),
  ('offer_version_created', 'pipeline', true),
  ('offer_sent', 'pipeline', true),
  ('offer_viewed', 'pipeline', false),
  ('offer_accepted', 'pipeline', false),
  ('offer_declined', 'pipeline', false),
  ('offer_pdf_downloaded', 'pipeline', false),
  ('offer_invoiced', 'pipeline', true),
  ('offer_value_applied', 'pipeline', true),
  ('offer_profile_saved', 'pipeline', true)
on conflict (event) do nothing;
