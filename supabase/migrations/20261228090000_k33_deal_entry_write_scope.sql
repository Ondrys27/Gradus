-- =============================================================================
-- K33: who may not update a deal does not write into its history either
--   An entry of a deal (note, call, meeting, e-mail, sms, other with a deal)
--   was guarded by the deal's rules only through the deal's own policies.
--   With a contact on the entry the contacts' policies of the space opened
--   insert, update and delete too, so a worker who only sees the deal (or
--   has contacts without pipeline) could write into its history through the
--   contact. Restrictive: an entry of a deal is inserted, changed and
--   deleted only by who may update the deal (deal_entry_writable), whatever
--   other policy lets the row in. Rows the app logs itself (a sent e-mail,
--   a move) and rows without a deal stay as they were.
-- Additive: three restrictive policies.
-- =============================================================================

drop policy if exists contact_activities_deal_entry_insert_writable on public.contact_activities;
create policy contact_activities_deal_entry_insert_writable on public.contact_activities
  as restrictive for insert to authenticated
  with check (
    deal_id is null
    or type::text not in ('note', 'call', 'meeting', 'email', 'sms', 'other')
    or public.deal_entry_writable(deal_id)
  );

drop policy if exists contact_activities_deal_entry_update_writable on public.contact_activities;
create policy contact_activities_deal_entry_update_writable on public.contact_activities
  as restrictive for update to authenticated
  using (
    deal_id is null
    or type::text not in ('note', 'call', 'meeting', 'email', 'sms', 'other')
    or public.deal_entry_writable(deal_id)
  )
  with check (
    deal_id is null
    or type::text not in ('note', 'call', 'meeting', 'email', 'sms', 'other')
    or public.deal_entry_writable(deal_id)
  );

drop policy if exists contact_activities_deal_entry_delete_writable on public.contact_activities;
create policy contact_activities_deal_entry_delete_writable on public.contact_activities
  as restrictive for delete to authenticated
  using (
    deal_id is null
    or type::text not in ('note', 'call', 'meeting', 'email', 'sms', 'other')
    or public.deal_entry_writable(deal_id)
  );
