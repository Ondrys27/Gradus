-- =============================================================================
-- Files attached to a report: "Attach files" in "Report a problem" and on the
-- support page, beside "Capture this screen" (the old screenshot stays).
--
--   * Private bucket bug-attachments: images (PNG, JPG, WEBP, HEIC, GIF) up to
--     10 MB and short videos (MP4, MOV) up to 25 MB; the per-type limit is
--     checked by the server, the bucket holds the larger one. No client
--     policies: the browser uploads through a signed upload link the server
--     issues, and only the administration reads, through short signed links.
--   * bug_report_uploads: every upload link the server issued (path, who,
--     declared name, type and size). Counts the hourly limit and ties an
--     upload to its sender, so a report can only claim the sender's own files.
--     Server only: RLS without policies and no grants.
--   * bug_reports.attachments: the files the report kept, as
--     [{path, name, mime, size}], at most 5.
--   * bug_report_upload_slot(): the next upload link within the limit.
--   * purge_bug_report_uploads(): the stale unclaimed uploads (a day old),
--     their rows deleted, their paths returned for the daily cron to remove.
-- Only additive.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-attachments',
  'bug-attachments',
  false,
  26214400,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'image/gif',
    'video/mp4', 'video/quicktime'
  ]
)
on conflict (id) do nothing;

alter table public.bug_reports
  add column attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 5);

create table public.bug_report_uploads (
  id uuid primary key default gen_random_uuid(),
  path text not null unique check (char_length(path) between 1 and 300),
  -- The signed-in sender; null = an anonymous one on the support page, known by ip_hash.
  user_id uuid references auth.users (id) on delete cascade,
  ip_hash text check (char_length(ip_hash) <= 128),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (mime in (
    'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'image/gif',
    'video/mp4', 'video/quicktime'
  )),
  size bigint not null check (size between 1 and 26214400),
  report_id uuid references public.bug_reports (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint bug_report_uploads_sender check (user_id is not null or ip_hash is not null)
);

create index bug_report_uploads_user_idx on public.bug_report_uploads (user_id, created_at);
create index bug_report_uploads_ip_idx on public.bug_report_uploads (ip_hash, created_at);
create index bug_report_uploads_report_idx on public.bug_report_uploads (report_id);

alter table public.bug_report_uploads enable row level security;
revoke all on table public.bug_report_uploads from public, anon, authenticated;
grant select, insert, update, delete on table public.bug_report_uploads to service_role;

-- Records one upload link and returns its id, or null when the sender has
-- reached the hourly limit (a signed-in account by its id, an anonymous one by
-- the address fingerprint). The advisory lock serialises parallel requests.
create or replace function public.bug_report_upload_slot(
  _user_id uuid,
  _ip_hash text,
  _path text,
  _name text,
  _mime text,
  _size bigint,
  _limit integer default 30
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  _recent integer;
  _id uuid;
begin
  if _user_id is null and coalesce(_ip_hash, '') = '' then
    raise exception 'bug_report_upload_slot needs a sender';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('bug_report_upload:' || coalesce(_user_id::text, _ip_hash), 0)
  );
  select count(*) into _recent
  from public.bug_report_uploads u
  where u.created_at > now() - interval '1 hour'
    and (
      (_user_id is not null and u.user_id = _user_id)
      or (_user_id is null and u.user_id is null and u.ip_hash = _ip_hash)
    );
  if _recent >= _limit then
    return null;
  end if;
  insert into public.bug_report_uploads (path, user_id, ip_hash, name, mime, size)
  values (_path, _user_id, case when _user_id is null then _ip_hash end, _name, _mime, _size)
  returning id into _id;
  return _id;
end;
$$;

-- The uploads nobody attached to a report within a day: their rows go, their
-- paths come back for the cron to remove from the bucket.
create or replace function public.purge_bug_report_uploads(_limit integer default 500)
returns table (path text)
language plpgsql
set search_path = ''
as $$
begin
  return query
  with stale as (
    select u.id
    from public.bug_report_uploads u
    where u.report_id is null and u.created_at < now() - interval '1 day'
    order by u.created_at
    limit greatest(_limit, 0)
  )
  delete from public.bug_report_uploads u
  using stale
  where u.id = stale.id
  returning u.path;
end;
$$;

revoke all on function public.bug_report_upload_slot(uuid, text, text, text, text, bigint, integer) from public, anon, authenticated;
grant execute on function public.bug_report_upload_slot(uuid, text, text, text, text, bigint, integer) to service_role;
revoke all on function public.purge_bug_report_uploads(integer) from public, anon, authenticated;
grant execute on function public.purge_bug_report_uploads(integer) to service_role;
