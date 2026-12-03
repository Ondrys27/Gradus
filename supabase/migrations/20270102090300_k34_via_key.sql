-- =============================================================================
-- Review of phase 34 (K34): the "through Grady / through Claude" label can not
-- be forged from a browser.
--
-- Until now activity_via() trusted the bare header x-gradus-via, which any
-- signed-in client can send straight to Supabase with its own token. The
-- server's own clients (Grady's tools, the MCP server) now also send
-- x-gradus-via-key, a random secret only the service role can read
-- (server_via_key()). Without the right key every step is an ordinary step in
-- the app ('app'); the label grants nothing, so a missing key only loses the
-- label.
--
-- Adds one table (no client access) with one generated row and one function,
-- replaces activity_via(). No data changes.
-- =============================================================================

create table if not exists public.server_via_keys (
  id smallint primary key default 1 check (id = 1),
  secret text not null,
  created_at timestamptz not null default now()
);
alter table public.server_via_keys enable row level security;
revoke all on public.server_via_keys from public, anon, authenticated;

insert into public.server_via_keys (id, secret)
values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

/** The secret the server's own clients send with x-gradus-via. Service role. */
create or replace function public.server_via_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select k.secret from public.server_via_keys k where k.id = 1;
$$;
revoke execute on function public.server_via_key() from public, anon, authenticated;
grant execute on function public.server_via_key() to service_role;

/** How the current request was made: the label the server's own clients send, with their key. */
create or replace function public.activity_via()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _raw text := nullif(current_setting('request.headers', true), '');
  _via text;
  _key text;
begin
  if _raw is null then
    return 'app';
  end if;
  begin
    _via := _raw::json ->> 'x-gradus-via';
    _key := _raw::json ->> 'x-gradus-via-key';
  exception when others then
    return 'app';
  end;
  if _via is null or _via not in ('grady', 'mcp') or _key is null then
    return 'app';
  end if;
  if not exists (select 1 from public.server_via_keys k where k.id = 1 and k.secret = _key) then
    return 'app';
  end if;
  return _via;
end;
$$;
revoke execute on function public.activity_via() from public, anon, authenticated;
