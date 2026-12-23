-- =============================================================================
-- K36: offer numbers without gaps and without duplicates.
--   * The number is made before the e-mail leaves (the PDF prints it), so an
--     e-mail that fails leaves a draft that already holds its number. Deleting
--     that draft would leave a hole in the series: the first version of an
--     offer with a number is never deleted by the app (offer_numbered). Later
--     drafts share the number of the first version and may still go; the
--     database's own deletes (a deal leaving the trash, the tutorial, account
--     deletion) are not client requests and are not stopped.
--   * One number per offer of a space, held by an index besides the counter's
--     row lock.
-- Additive only: a new function, trigger and index.
-- =============================================================================

-- Not SECURITY DEFINER: is_client_request() tells the app's deletes by the caller's role.
create or replace function public.offers_delete_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_client_request() and old.number is not null and old.id = old.root_id then
    raise exception 'offer_numbered' using errcode = 'check_violation';
  end if;
  return old;
end;
$$;
revoke execute on function public.offers_delete_guard() from public, anon, authenticated;

drop trigger if exists offers_delete_guard on public.offers;
create trigger offers_delete_guard
  before delete on public.offers
  for each row execute function public.offers_delete_guard();

create unique index if not exists offers_number_unique_idx
  on public.offers (user_id, number)
  where number is not null and id = root_id;
