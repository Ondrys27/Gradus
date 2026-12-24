# Víc firem: co přepsat (37.1)

Vygenerováno `bun scripts/owner-rewrite.ts` ze všech migrací v PGlite
(poslední 20270111090000_owner_helpers.sql). Needitovat ručně, po změně migrací spustit znovu.
Plán je v [vic-firem.md](vic-firem.md), cesta B, kroky 2 a 3.

Každý výskyt `auth.uid()` (i proměnné, kterou funkce z `auth.uid()` naplní) je
zařazený podle okolí (pravidla v `scripts/owner-rewrite/classify.ts`):

- **prostor**: porovnává se s majitelem nebo prostorem (`user_id` firemní tabulky,
  `owner_id`, `space_id`, vlastní prostor v seznamu prostorů). Tohle 37.2 a 37.3
  přepíší na `owned_spaces()` / `is_space_owner()`.
- **aktér**: člověk, který jedná nebo o kterého jde (`actor_id`, `created_by`,
  `completed_by`, `sender_*`, `assignee_id`, účet v `memberships` / `workers`,
  `has_role`). Toho se přepis nedotkne.
- **přihlášený**: jen `auth.uid() is (not) null`.
- **nejasné**: okolí nic neříká, rozhodne člověk při přepisu.

`current_workspace_id()` samo `auth.uid()` neporovnává (jen přes `default_space_id()`
a `is_space_member()`), přepisuje se spolu s nimi v 37.3.

Zařazení je strojové. Pravidla a funkce se smíšeným výskytem přepisují jen část
„prostor“; výsledek vždy hlídá `src/lib/supabase/owner-equivalence.test.ts`.

## Souhrn

- Pravidla: 384 na 187 tabulkách s RLS, z toho 305 s `auth.uid()`:
  234 přepsat, 3 projít ručně, 68 nechat (jen aktér).
- Funkce s `auth.uid()`: 267: 97 přepsat,
  21 projít ručně, 149 nechat (jen aktér nebo přihlášený).

## Pravidla k přepsání (37.2)

| Tabulka | Pravidlo | Příkaz | auth.uid() jako |
|---|---|---|---|
| attachments | attachments_delete_own | DELETE | attachments.user_id (prostor) |
| attachments | attachments_select_own | SELECT | attachments.user_id (prostor) |
| availability_overrides | availability_overrides_select | SELECT | availability_overrides.user_id (aktér); availability_overrides.space_id (prostor) |
| availability_rules | availability_rules_select | SELECT | availability_rules.user_id (aktér); availability_rules.space_id (prostor) |
| billing_profiles | billing_profiles_insert_own | INSERT | billing_profiles.user_id (prostor) |
| billing_profiles | billing_profiles_select_own | SELECT | billing_profiles.user_id (prostor) |
| billing_profiles | billing_profiles_update_own | UPDATE | billing_profiles.user_id (prostor) ×2 |
| bookings | bookings_select | SELECT | bookings.host_user_id (aktér); bookings.space_id (prostor) |
| calendar_connection_calendars | calendar_connection_calendars_select | SELECT | calendar_connection_calendars.user_id (prostor) |
| calendar_connections | calendar_connections_select | SELECT | calendar_connections.user_id (prostor) |
| calendar_events | calendar_events_create_permission (restriktivní) | INSERT | calendar_events.user_id (prostor) |
| calendar_events | calendar_events_delete_permission (restriktivní) | DELETE | calendar_events.user_id (prostor); calendar_events.actor_id (aktér); calendar_events.calendar_owner_id (aktér) |
| calendar_events | calendar_events_delete_workspace | DELETE | calendar_events.user_id (prostor) |
| calendar_events | calendar_events_insert_workspace | INSERT | calendar_events.user_id (prostor) |
| calendar_events | calendar_events_private_delete (restriktivní) | DELETE | calendar_events.user_id (prostor); calendar_events.actor_id (aktér) |
| calendar_events | calendar_events_private_select (restriktivní) | SELECT | calendar_events.user_id (prostor); calendar_events.actor_id (aktér) |
| calendar_events | calendar_events_private_update (restriktivní) | UPDATE | calendar_events.user_id (prostor); calendar_events.actor_id (aktér) |
| calendar_events | calendar_events_scope_select (restriktivní) | SELECT | calendar_events.user_id (prostor); calendar_events.actor_id (aktér); calendar_events.calendar_owner_id (aktér) |
| calendar_events | calendar_events_select_workspace | SELECT | calendar_events.user_id (prostor) |
| calendar_events | calendar_events_update_permission (restriktivní) | UPDATE | calendar_events.user_id (prostor); calendar_events.actor_id (aktér); calendar_events.calendar_owner_id (aktér) |
| calendar_events | calendar_events_update_workspace | UPDATE | calendar_events.user_id (prostor) ×2 |
| calendar_external_links | calendar_external_links_select | SELECT | calendar_external_links.user_id (prostor) |
| calendar_subscriptions | calendar_subscriptions_delete | DELETE | calendar_subscriptions.user_id (prostor) |
| calendar_subscriptions | calendar_subscriptions_select | SELECT | calendar_subscriptions.user_id (prostor) |
| calendar_subscriptions | calendar_subscriptions_update | UPDATE | calendar_subscriptions.user_id (prostor) ×2 |
| cold_calling_meeting_settings | cold_calling_meeting_settings_delete | DELETE | cold_calling_meeting_settings.space_id (prostor) |
| cold_calling_meeting_settings | cold_calling_meeting_settings_insert | INSERT | cold_calling_meeting_settings.space_id (prostor) |
| cold_calling_meeting_settings | cold_calling_meeting_settings_update | UPDATE | cold_calling_meeting_settings.space_id (prostor) ×2 |
| contact_activities | contact_activities_deal_author_delete (restriktivní) | DELETE | contact_activities.actor_id (aktér); contact_activities.user_id (prostor) |
| contact_activities | contact_activities_deal_author_update (restriktivní) | UPDATE | contact_activities.actor_id (aktér); contact_activities.user_id (prostor) |
| contact_activities | contact_activities_delete_workspace | DELETE | contact_activities.user_id (prostor) |
| contact_activities | contact_activities_insert_workspace | INSERT | contact_activities.user_id (prostor) |
| contact_activities | contact_activities_scope_own_select (restriktivní) | SELECT | contact_activities.user_id (prostor) |
| contact_activities | contact_activities_scope_select (restriktivní) | SELECT | contact_activities.user_id (prostor) |
| contact_activities | contact_activities_select_workspace | SELECT | contact_activities.user_id (prostor) |
| contact_activities | contact_activities_update_workspace | UPDATE | contact_activities.user_id (prostor) ×2 |
| contact_assignees | contact_assignees_select | SELECT | contact_assignees.user_id (prostor) |
| contact_email_lookups | contact_email_lookups_scope_own_select (restriktivní) | SELECT | contact_email_lookups.user_id (prostor) |
| contact_email_lookups | contact_email_lookups_select | SELECT | contact_email_lookups.user_id (prostor) |
| contact_table_entries | contact_table_entries_scope_own_select (restriktivní) | SELECT | contact_table_entries.user_id (prostor) |
| contact_table_entries | contact_table_entries_scope_select (restriktivní) | SELECT | contact_table_entries.user_id (prostor) |
| contact_table_entries | contact_table_entries_select_workspace | SELECT | contact_table_entries.user_id (prostor) |
| contact_table_fields | contact_table_fields_delete_workspace | DELETE | contact_table_fields.user_id (prostor) |
| contact_table_fields | contact_table_fields_insert_workspace | INSERT | contact_table_fields.user_id (prostor) |
| contact_table_fields | contact_table_fields_scope_select (restriktivní) | SELECT | contact_table_fields.user_id (prostor) |
| contact_table_fields | contact_table_fields_select_workspace | SELECT | contact_table_fields.user_id (prostor) |
| contact_table_fields | contact_table_fields_update_workspace | UPDATE | contact_table_fields.user_id (prostor) ×2 |
| contact_table_moves | contact_table_moves_scope_own_select (restriktivní) | SELECT | contact_table_moves.user_id (prostor) |
| contact_table_moves | contact_table_moves_scope_select (restriktivní) | SELECT | contact_table_moves.user_id (prostor) |
| contact_table_moves | contact_table_moves_select_workspace | SELECT | contact_table_moves.user_id (prostor) |
| contact_tables | contact_tables_delete_workspace | DELETE | contact_tables.user_id (prostor) |
| contact_tables | contact_tables_insert_workspace | INSERT | contact_tables.user_id (prostor) |
| contact_tables | contact_tables_scope_select (restriktivní) | SELECT | contact_tables.user_id (prostor) |
| contact_tables | contact_tables_select_workspace | SELECT | contact_tables.user_id (prostor) |
| contact_tables | contact_tables_update_workspace | UPDATE | contact_tables.user_id (prostor) ×2 |
| contacts | contacts_create_permission (restriktivní) | INSERT | contacts.user_id (prostor) |
| contacts | contacts_delete_permission (restriktivní) | DELETE | contacts.user_id (prostor) |
| contacts | contacts_delete_workspace | DELETE | contacts.user_id (prostor) |
| contacts | contacts_insert_workspace | INSERT | contacts.user_id (prostor) |
| contacts | contacts_scope_own_delete (restriktivní) | DELETE | contacts.user_id (prostor) |
| contacts | contacts_scope_own_select (restriktivní) | SELECT | contacts.user_id (prostor) |
| contacts | contacts_scope_own_update (restriktivní) | UPDATE | contacts.user_id (prostor) |
| contacts | contacts_scope_tables_delete (restriktivní) | DELETE | contacts.user_id (prostor) |
| contacts | contacts_scope_tables_select (restriktivní) | SELECT | contacts.user_id (prostor) |
| contacts | contacts_scope_tables_update (restriktivní) | UPDATE | contacts.user_id (prostor) |
| contacts | contacts_select_workspace | SELECT | contacts.user_id (prostor) |
| contacts | contacts_update_permission (restriktivní) | UPDATE | contacts.user_id (prostor) |
| contacts | contacts_update_workspace | UPDATE | contacts.user_id (prostor) ×2 |
| crm_tasks | crm_tasks_delete_workspace | DELETE | crm_tasks.user_id (prostor); crm_tasks.assignee_id (aktér) |
| crm_tasks | crm_tasks_insert_workspace | INSERT | crm_tasks.user_id (prostor) |
| crm_tasks | crm_tasks_select_workspace | SELECT | crm_tasks.user_id (prostor); crm_tasks.assignee_id (aktér) |
| crm_tasks | crm_tasks_update_workspace | UPDATE | crm_tasks.user_id (prostor) ×2; crm_tasks.assignee_id (aktér) ×2 |
| dashboard_defaults | dashboard_defaults_owner_all | ALL | dashboard_defaults.space_id (prostor) ×2 |
| deal_assignees | deal_assignees_delete | DELETE | deal_assignees.user_id (prostor) |
| deal_assignees | deal_assignees_insert | INSERT | deal_assignees.user_id (prostor) |
| deal_contacts | deal_contacts_delete_permission (restriktivní) | DELETE | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_delete_workspace | DELETE | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_insert_permission (restriktivní) | INSERT | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_insert_workspace | INSERT | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_scope_own_insert (restriktivní) | INSERT | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_scope_own_select (restriktivní) | SELECT | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_scope_own_update (restriktivní) | UPDATE | deal_contacts.user_id (prostor) ×2 |
| deal_contacts | deal_contacts_select_workspace | SELECT | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_update_permission (restriktivní) | UPDATE | deal_contacts.user_id (prostor) |
| deal_contacts | deal_contacts_update_workspace | UPDATE | deal_contacts.user_id (prostor) ×2 |
| deal_events | deal_events_select_workspace | SELECT | deal_events.user_id (prostor) |
| deals | deals_create_permission (restriktivní) | INSERT | deals.user_id (prostor) |
| deals | deals_delete_permission (restriktivní) | DELETE | deals.user_id (prostor); deals.assignee_id (aktér) |
| deals | deals_delete_workspace | DELETE | deals.user_id (prostor) |
| deals | deals_insert_workspace | INSERT | deals.user_id (prostor) |
| deals | deals_scope_own_contacts_delete (restriktivní) | DELETE | deals.user_id (prostor) |
| deals | deals_scope_own_contacts_insert (restriktivní) | INSERT | deals.user_id (prostor) |
| deals | deals_scope_own_contacts_select (restriktivní) | SELECT | deals.user_id (prostor) |
| deals | deals_scope_own_contacts_update (restriktivní) | UPDATE | deals.user_id (prostor) |
| deals | deals_scope_own_contacts_write (restriktivní) | UPDATE | deals.user_id (prostor) |
| deals | deals_scope_select (restriktivní) | SELECT | deals.user_id (prostor); deals.assignee_id (aktér) |
| deals | deals_scope_stages_delete (restriktivní) | DELETE | deals.user_id (prostor) |
| deals | deals_scope_stages_select (restriktivní) | SELECT | deals.user_id (prostor) |
| deals | deals_scope_stages_update (restriktivní) | UPDATE | deals.user_id (prostor) ×2 |
| deals | deals_scope_update (restriktivní) | UPDATE | deals.user_id (prostor); deals.assignee_id (aktér) |
| deals | deals_select_workspace | SELECT | deals.user_id (prostor) |
| deals | deals_update_workspace | UPDATE | deals.user_id (prostor) ×2 |
| event_types | event_types_owner_deactivate | UPDATE | event_types.space_id (prostor) ×2 |
| event_types | event_types_select | SELECT | event_types.user_id (aktér); event_types.space_id (prostor) |
| finance_plan_cells | finance_plan_cells_delete_workspace | DELETE | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_finance_delete (restriktivní) | DELETE | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_finance_insert (restriktivní) | INSERT | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_finance_update (restriktivní) | UPDATE | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_finance_view (restriktivní) | SELECT | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_insert_workspace | INSERT | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_select_workspace | SELECT | finance_plan_cells.user_id (prostor) |
| finance_plan_cells | finance_plan_cells_update_workspace | UPDATE | finance_plan_cells.user_id (prostor) ×2 |
| finance_plan_months | finance_plan_months_delete_workspace | DELETE | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_finance_delete (restriktivní) | DELETE | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_finance_insert (restriktivní) | INSERT | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_finance_update (restriktivní) | UPDATE | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_finance_view (restriktivní) | SELECT | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_insert_workspace | INSERT | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_select_workspace | SELECT | finance_plan_months.user_id (prostor) |
| finance_plan_months | finance_plan_months_update_workspace | UPDATE | finance_plan_months.user_id (prostor) ×2 |
| finance_plan_rows | finance_plan_rows_delete_workspace | DELETE | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_finance_delete (restriktivní) | DELETE | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_finance_insert (restriktivní) | INSERT | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_finance_update (restriktivní) | UPDATE | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_finance_view (restriktivní) | SELECT | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_insert_workspace | INSERT | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_select_workspace | SELECT | finance_plan_rows.user_id (prostor) |
| finance_plan_rows | finance_plan_rows_update_workspace | UPDATE | finance_plan_rows.user_id (prostor) ×2 |
| invoice_profiles | invoice_profiles_insert_owner | INSERT | invoice_profiles.user_id (prostor) |
| invoice_profiles | invoice_profiles_select_workspace | SELECT | invoice_profiles.user_id (prostor) |
| invoice_profiles | invoice_profiles_update_owner | UPDATE | invoice_profiles.user_id (prostor) ×2 |
| invoices | invoices_delete_permission (restriktivní) | DELETE | invoices.user_id (prostor) |
| invoices | invoices_delete_workspace | DELETE | invoices.user_id (prostor) |
| invoices | invoices_insert_permission (restriktivní) | INSERT | invoices.user_id (prostor) |
| invoices | invoices_insert_workspace | INSERT | invoices.user_id (prostor) |
| invoices | invoices_select_workspace | SELECT | invoices.user_id (prostor) |
| invoices | invoices_update_permission (restriktivní) | UPDATE | invoices.user_id (prostor) |
| invoices | invoices_update_workspace | UPDATE | invoices.user_id (prostor) ×2 |
| invoices | invoices_view_permission (restriktivní) | SELECT | invoices.user_id (prostor) |
| jarvis_suggestions | jarvis_suggestions_select_own | SELECT | jarvis_suggestions.user_id (prostor) |
| jarvis_suggestions | jarvis_suggestions_update_own | UPDATE | jarvis_suggestions.user_id (prostor) ×2 |
| mcp_space_settings | mcp_space_settings_insert | INSERT | mcp_space_settings.space_id (prostor) |
| mcp_space_settings | mcp_space_settings_select | SELECT | mcp_space_settings.space_id (prostor) |
| mcp_space_settings | mcp_space_settings_update | UPDATE | mcp_space_settings.space_id (prostor) ×2 |
| meeting_surveys | meeting_surveys_delete_workspace | DELETE | meeting_surveys.user_id (prostor) |
| meeting_surveys | meeting_surveys_insert_workspace | INSERT | meeting_surveys.user_id (prostor) |
| meeting_surveys | meeting_surveys_select_workspace | SELECT | meeting_surveys.user_id (prostor) |
| meeting_surveys | meeting_surveys_update_workspace | UPDATE | meeting_surveys.user_id (prostor) ×2 |
| memberships | memberships_select_own | SELECT | memberships.user_id (aktér); memberships.space_id (prostor) |
| milestone_shares | milestone_shares_select | SELECT | milestone_shares.space_id (prostor) |
| milestones | milestones_delete_workspace | DELETE | milestones.user_id (prostor) |
| milestones | milestones_insert_workspace | INSERT | milestones.user_id (prostor) |
| milestones | milestones_select_workspace | SELECT | milestones.user_id (prostor); milestones.created_by (aktér) |
| milestones | milestones_update_workspace | UPDATE | milestones.user_id (prostor) ×2 |
| note_links | note_links_delete_own | DELETE | note_links.user_id (prostor) |
| note_links | note_links_insert_own | INSERT | note_links.user_id (prostor); tasks.user_id (prostor); milestones.user_id (prostor); deals.user_id (prostor) |
| note_links | note_links_select_own | SELECT | note_links.user_id (prostor) |
| note_mentions | note_mentions_select | SELECT | note_mentions.user_id (prostor) |
| offer_profiles | offer_profiles_insert_owner | INSERT | offer_profiles.user_id (prostor) |
| offer_profiles | offer_profiles_select | SELECT | offer_profiles.user_id (prostor) |
| offer_profiles | offer_profiles_update_owner | UPDATE | offer_profiles.user_id (prostor) ×2 |
| payments | payments_select_own | SELECT | payments.user_id (prostor) |
| pipeline_stages | pipeline_stages_delete_workspace | DELETE | pipeline_stages.user_id (prostor) |
| pipeline_stages | pipeline_stages_insert_workspace | INSERT | pipeline_stages.user_id (prostor) |
| pipeline_stages | pipeline_stages_select_workspace | SELECT | pipeline_stages.user_id (prostor) |
| pipeline_stages | pipeline_stages_update_workspace | UPDATE | pipeline_stages.user_id (prostor) ×2 |
| price_list_items | price_list_items_delete | DELETE | price_list_items.user_id (prostor) |
| price_list_items | price_list_items_insert | INSERT | price_list_items.user_id (prostor) |
| price_list_items | price_list_items_select | SELECT | price_list_items.user_id (prostor) |
| price_list_items | price_list_items_update | UPDATE | price_list_items.user_id (prostor) ×2 |
| price_lists | price_lists_delete | DELETE | price_lists.user_id (prostor) |
| price_lists | price_lists_insert | INSERT | price_lists.user_id (prostor) |
| price_lists | price_lists_select | SELECT | price_lists.user_id (prostor) |
| price_lists | price_lists_update | UPDATE | price_lists.user_id (prostor) ×2 |
| profiles | profiles_select_my_workers | SELECT | workers.owner_id (prostor) |
| prospecting_segments | prospecting_segments_select_workspace | SELECT | prospecting_segments.user_id (prostor); prospecting_segments.actor_id (aktér) |
| recurring_payments | recurring_payments_delete_workspace | DELETE | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_finance_delete (restriktivní) | DELETE | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_finance_insert (restriktivní) | INSERT | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_finance_update (restriktivní) | UPDATE | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_finance_view (restriktivní) | SELECT | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_insert_workspace | INSERT | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_select_workspace | SELECT | recurring_payments.user_id (prostor) |
| recurring_payments | recurring_payments_update_workspace | UPDATE | recurring_payments.user_id (prostor) ×2 |
| reward_drafts | reward_drafts_owner_all | ALL | reward_drafts.owner_id (prostor) ×2 |
| reward_rules | reward_rules_owner_all | ALL | reward_rules.owner_id (prostor) ×2 |
| sales_analyses | sales_analyses_delete_own | DELETE | sales_analyses.user_id (prostor) |
| sales_analyses | sales_analyses_select_own | SELECT | sales_analyses.user_id (prostor) |
| scheduler_profiles | scheduler_profiles_select | SELECT | scheduler_profiles.user_id (aktér); scheduler_profiles.space_id (prostor) |
| space_tutorials | space_tutorials_insert | INSERT | space_tutorials.user_id (aktér); space_tutorials.space_id (prostor) |
| space_tutorials | space_tutorials_update | UPDATE | space_tutorials.user_id (aktér) ×2; space_tutorials.space_id (prostor) |
| subscriptions | subscriptions_select_own | SELECT | subscriptions.user_id (prostor) |
| task_attachments | task_attachments_delete | DELETE | task_attachments.space_id (prostor); task_attachments.created_by (aktér) |
| task_attachments | task_attachments_insert | INSERT | task_attachments.created_by (aktér); task_attachments.space_id (prostor) |
| task_attachments | task_attachments_select | SELECT | task_attachments.space_id (prostor) |
| task_comments | task_comments_insert | INSERT | task_comments.author_id (aktér); task_comments.space_id (prostor) |
| task_comments | task_comments_select | SELECT | task_comments.space_id (prostor) |
| task_comments | task_comments_update | UPDATE | task_comments.author_id (aktér) ×2; task_comments.space_id (prostor) |
| task_dependencies | task_dependencies_select | SELECT | task_dependencies.space_id (prostor) |
| task_links | task_links_delete | DELETE | task_links.space_id (prostor); task_links.created_by (aktér) |
| task_links | task_links_insert | INSERT | task_links.created_by (aktér); task_links.space_id (prostor) |
| task_links | task_links_select | SELECT | task_links.space_id (prostor) |
| tasks | tasks_delete_workspace | DELETE | tasks.user_id (prostor) |
| tasks | tasks_insert_workspace | INSERT | tasks.user_id (prostor) |
| tasks | tasks_select_workspace | SELECT | tasks.user_id (prostor) |
| tasks | tasks_update_workspace | UPDATE | tasks.user_id (prostor) ×2 |
| transactions | transactions_delete_workspace | DELETE | transactions.user_id (prostor) |
| transactions | transactions_finance_delete (restriktivní) | DELETE | transactions.user_id (prostor) |
| transactions | transactions_finance_insert (restriktivní) | INSERT | transactions.user_id (prostor) |
| transactions | transactions_finance_update (restriktivní) | UPDATE | transactions.user_id (prostor) |
| transactions | transactions_finance_view (restriktivní) | SELECT | transactions.user_id (prostor) |
| transactions | transactions_insert_workspace | INSERT | transactions.user_id (prostor) |
| transactions | transactions_select_workspace | SELECT | transactions.user_id (prostor) |
| transactions | transactions_update_workspace | UPDATE | transactions.user_id (prostor) ×2 |
| trash_items | trash_items_select_own | SELECT | trash_items.user_id (aktér); trash_items.space_id (prostor) |
| user_settings | user_settings_delete_own | DELETE | user_settings.user_id (prostor) |
| user_settings | user_settings_insert_own | INSERT | user_settings.user_id (prostor) |
| user_settings | user_settings_select_own | SELECT | user_settings.user_id (prostor) |
| user_settings | user_settings_update_own | UPDATE | user_settings.user_id (prostor) ×2 |
| work_sessions | work_sessions_owner_select | SELECT | work_sessions.owner_id (prostor) |
| worker_dashboard_widgets | worker_dashboard_widgets_owner_all | ALL | worker_dashboard_widgets.owner_id (prostor) ×2 |
| worker_data_scopes | worker_data_scopes_owner_all | ALL | worker_data_scopes.owner_id (prostor) ×2 |
| worker_documents | worker_documents_select | SELECT | worker_documents.owner_id (prostor) |
| worker_earnings | worker_earnings_owner_all | ALL | worker_earnings.owner_id (prostor) ×2 |
| worker_group_members | worker_group_members_owner_all | ALL | worker_group_members.owner_id (prostor) ×2 |
| worker_groups | worker_groups_owner_all | ALL | worker_groups.owner_id (prostor) ×2 |
| worker_invites | worker_invites_owner_all | ALL | worker_invites.owner_id (prostor) ×2 |
| worker_nav_defaults | worker_nav_defaults_owner_all | ALL | worker_nav_defaults.owner_id (prostor) ×2 |
| worker_payments | worker_payments_owner_all | ALL | worker_payments.owner_id (prostor) ×2 |
| worker_permission_grants | worker_permission_grants_owner_all | ALL | worker_permission_grants.owner_id (prostor) ×2 |
| worker_permissions | worker_permissions_owner_all | ALL | worker_permissions.owner_id (prostor) ×2 |
| worker_tasks | worker_tasks_owner_all | ALL | worker_tasks.owner_id (prostor) ×2 |
| workers | workers_owner_all | ALL | workers.owner_id (prostor) ×2 |
| storage.objects | task_files_delete | DELETE | task-files/<space>/… (prostor); objects.owner (aktér) |

## Pravidla projít ručně

| Tabulka | Pravidlo | Příkaz | auth.uid() jako |
|---|---|---|---|
| storage.objects | attachments_delete_own | DELETE | attachments: first folder (nejasné) |
| storage.objects | attachments_insert_own | INSERT | attachments: first folder (nejasné) |
| storage.objects | attachments_select_own | SELECT | attachments: first folder (nejasné) |

## Pravidla jen s aktérem (nechat)

| Tabulka | Pravidlo | Příkaz | auth.uid() jako |
|---|---|---|---|
| account_notifications | account_notifications_select_own | SELECT | account_notifications.user_id (aktér) |
| availability_overrides | availability_overrides_delete | DELETE | availability_overrides.user_id (aktér) |
| availability_overrides | availability_overrides_insert | INSERT | availability_overrides.user_id (aktér) |
| availability_overrides | availability_overrides_update | UPDATE | availability_overrides.user_id (aktér) ×2 |
| availability_rules | availability_rules_delete | DELETE | availability_rules.user_id (aktér) |
| availability_rules | availability_rules_insert | INSERT | availability_rules.user_id (aktér) |
| availability_rules | availability_rules_update | UPDATE | availability_rules.user_id (aktér) ×2 |
| bug_reports | bug_reports_select_own | SELECT | bug_reports.user_id (aktér) |
| calendar_event_attendees | calendar_event_attendees_select | SELECT | calendar_event_attendees.user_id (aktér) |
| calendar_share_requests | calendar_share_requests_select | SELECT | calendar_share_requests.user_id (aktér); calendar_share_requests.to_user_id (aktér) |
| calendar_shares | calendar_shares_select | SELECT | calendar_shares.user_id (aktér) |
| calendar_view_people | calendar_view_people_delete | DELETE | calendar_view_people.user_id (aktér) |
| calendar_view_people | calendar_view_people_insert | INSERT | calendar_view_people.user_id (aktér) |
| calendar_view_people | calendar_view_people_select | SELECT | calendar_view_people.user_id (aktér) |
| calendar_view_people | calendar_view_people_update | UPDATE | calendar_view_people.user_id (aktér) ×2 |
| custom_themes | custom_themes_own | ALL | custom_themes.user_id (aktér) ×2 |
| dashboard_layouts | dashboard_layouts_own | ALL | dashboard_layouts.user_id (aktér) ×2 |
| deal_attachments | deal_attachments_insert | INSERT | deal_attachments.created_by (aktér) |
| event_types | event_types_delete | DELETE | event_types.user_id (aktér) |
| event_types | event_types_insert | INSERT | event_types.user_id (aktér) |
| event_types | event_types_update | UPDATE | event_types.user_id (aktér) ×2 |
| feature_requests | feature_requests_delete_own | DELETE | feature_requests.user_id (aktér) |
| feature_requests | feature_requests_insert_own | INSERT | feature_requests.user_id (aktér) |
| feature_requests | feature_requests_select_own | SELECT | feature_requests.user_id (aktér) |
| feature_requests | feature_requests_update_own | UPDATE | feature_requests.user_id (aktér) ×2 |
| grady_actions | grady_actions_select_own | SELECT | grady_actions.user_id (aktér) |
| jarvis_conversations | jarvis_conversations_delete_own | DELETE | jarvis_conversations.user_id (aktér) |
| jarvis_conversations | jarvis_conversations_insert_own | INSERT | jarvis_conversations.user_id (aktér) |
| jarvis_conversations | jarvis_conversations_select_own | SELECT | jarvis_conversations.user_id (aktér) |
| jarvis_conversations | jarvis_conversations_update_own | UPDATE | jarvis_conversations.user_id (aktér) ×2 |
| jarvis_messages | jarvis_messages_delete_own | DELETE | jarvis_messages.user_id (aktér) |
| jarvis_messages | jarvis_messages_select_own | SELECT | jarvis_messages.user_id (aktér) |
| mcp_calls | mcp_calls_select_own | SELECT | mcp_calls.user_id (aktér) |
| mcp_grants | mcp_grants_select_own | SELECT | mcp_grants.user_id (aktér) |
| note_dismissals | note_dismissals_delete | DELETE | note_dismissals.user_id (aktér) |
| note_dismissals | note_dismissals_insert | INSERT | note_dismissals.user_id (aktér); notes.user_id (aktér) |
| note_dismissals | note_dismissals_select | SELECT | note_dismissals.user_id (aktér) |
| note_folders | note_folders_delete | DELETE | note_folders.user_id (aktér) |
| note_folders | note_folders_insert | INSERT | note_folders.user_id (aktér) |
| note_folders | note_folders_select | SELECT | note_folders.user_id (aktér) |
| note_folders | note_folders_update | UPDATE | note_folders.user_id (aktér) ×2 |
| notes | notes_delete | DELETE | notes.user_id (aktér) |
| notes | notes_insert | INSERT | notes.user_id (aktér) |
| notes | notes_select | SELECT | notes.user_id (aktér) |
| notes | notes_update | UPDATE | notes.user_id (aktér) ×2 |
| nps_responses | nps_responses_insert_own | INSERT | nps_responses.user_id (aktér) |
| nps_responses | nps_responses_select_own | SELECT | nps_responses.user_id (aktér) |
| profiles | profiles_select_own | SELECT | profiles.id (aktér) |
| profiles | profiles_update_own | UPDATE | profiles.id (aktér) ×2 |
| satisfaction_responses | satisfaction_responses_insert_own | INSERT | satisfaction_responses.user_id (aktér) |
| satisfaction_responses | satisfaction_responses_select_own | SELECT | satisfaction_responses.user_id (aktér) |
| scheduler_profiles | scheduler_profiles_delete | DELETE | scheduler_profiles.user_id (aktér) |
| scheduler_profiles | scheduler_profiles_insert | INSERT | scheduler_profiles.user_id (aktér) |
| scheduler_profiles | scheduler_profiles_update | UPDATE | scheduler_profiles.user_id (aktér) ×2 |
| space_tutorials | space_tutorials_select | SELECT | space_tutorials.user_id (aktér) |
| task_reads | task_reads_own | ALL | task_reads.user_id (aktér) ×2 |
| unlocks | unlocks_select_own | SELECT | unlocks.user_id (aktér) |
| unlocks | unlocks_update_own | UPDATE | unlocks.user_id (aktér) ×2 |
| user_achievements | user_achievements_select_own | SELECT | user_achievements.user_id (aktér) |
| user_roles | user_roles_select_own | SELECT | user_roles.user_id (aktér) |
| workers | workers_self_select | SELECT | workers.user_id (aktér) |
| xp_events | xp_events_select_own | SELECT | xp_events.user_id (aktér) |
| storage.objects | avatars_delete_own | DELETE | avatars/<person>/… (aktér) |
| storage.objects | avatars_insert_own | INSERT | avatars/<person>/… (aktér) |
| storage.objects | avatars_select_own | SELECT | avatars/<person>/… (aktér) |
| storage.objects | avatars_update_own | UPDATE | avatars/<person>/… (aktér) ×2 |
| storage.objects | bug_screenshots_select_author_or_owner | SELECT | bug-screenshots/<person>/… (aktér); has_role(…) (aktér) |
| storage.objects | deal_entry_files_delete | DELETE | objects.owner (aktér) |

## Funkce k přepsání (37.3)

| Funkce | Definer | auth.uid() jako |
|---|---|---|
| `activity_masked(_space uuid, _kind text, _summary jsonb)` | ano | _space (prostor) |
| `activity_masked_scope(_space uuid, _kind text, _object uuid, _summary jsonb)` | ano | is (not) null (přihlášený); _space (prostor) |
| `activity_visible_actors(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor); = any (…) (nejasné); other (nejasné) |
| `award_xp(_reason text, _ref_id text)` | ano | is (not) null (přihlášený); hashtext(… #1) (nejasné); ?.id (nejasné) ×2; game_timezone(_uid) (aktér); ?.user_id (nejasné) ×5; current_workspace_id() (prostor); tasks.user_id (prostor) ×2; tasks.completed_by (aktér); game_grant(_uid) (aktér) ×11; deals.user_id (prostor); other (nejasné) ×4; xp_events.user_id (aktér) ×4; contacts.user_id (prostor); game_streak(_uid) (aktér) ×2; unlocks.user_id (aktér); game_evaluate_achievements(_uid) (aktér) |
| `calendar_event_people(_event uuid)` | ano | calendar_event_attendees.user_id (aktér); calendar_events.user_id (prostor) ×2; calendar_events.actor_id (aktér) |
| `calendar_meeting_create(_space uuid, _title text, _starts timestamp with time zone, _ends timestamp with time zone, _attendees uuid[], _description text)` | ano | is (not) null (přihlášený); _space (prostor); unnest.p (nejasné); hashtext(… #1) (nejasné); calendar_event_attendees.invited_by (aktér) ×2; calendar_events.actor_id (aktér); calendar_events.calendar_owner_id (aktér); account_notifications.actor_id (aktér) |
| `calendar_my_shares(_space uuid)` | ano | calendar_person_sources(_person) (aktér); is (not) null (přihlášený); _space (prostor); calendar_shares.user_id (aktér) |
| `calendar_set_private_default(_calendar uuid, _private boolean)` | ano | is (not) null (přihlášený); calendar_connection_calendars.user_id (prostor) |
| `calendar_share_request_respond(_request uuid, _approve boolean, _level text)` | ano | is (not) null (přihlášený); ?.to_user_id (aktér); ?.user_id (nejasné); calendar_share_upsert(_owner) (prostor); calendar_person_sources(_person) (aktér); account_notifications.actor_id (aktér) ×2; account_notifications.user_id (aktér) ×2 |
| `calendar_share_set(_space uuid, _target_kind text, _target uuid, _level text, _calendars text[])` | ano | is (not) null (přihlášený); _target (nejasné); calendar_person_sources(_person) (aktér); calendar_share_upsert(_owner) (prostor) |
| `calendar_shared_event_delete(_event uuid)` | ano | is (not) null (přihlášený); _owner (prostor); _row.actor_id (aktér); calendar_share_levels_of(_viewer) (aktér) |
| `calendar_shared_event_save(_space uuid, _owner uuid, _event uuid, _title text, _kind text, _starts timestamp with time zone, _ends timestamp with time zone, _all_day boolean, _description text, _private boolean)` | ano | is (not) null (přihlášený); _owner (prostor) ×2; calendar_share_levels_of(_viewer) (aktér); calendar_events.actor_id (aktér); _row.actor_id (aktér) |
| `chat_member_token(_owner uuid)` | ano | is (not) null (přihlášený); _owner (prostor); workers.user_id (aktér) |
| `chat_messages_guard()` · trigger na chat_messages | ne | new.sender_user_id (chat_messages) (aktér); old.owner_id (chat_messages) (prostor) |
| `chat_set_muted_all(_channel uuid, _muted boolean)` | ano | chat_channels.owner_id (prostor) |
| `choose_path(_path_key text)` | ano | is (not) null (přihlášený); current_workspace_id() (prostor); hashtext(… #1) (nejasné); ?.id (nejasné); ?.user_id (nejasné); milestones.user_id (prostor) ×4; tasks.user_id (prostor); profiles.id (aktér) |
| `company_can_edit_worker(_worker_id uuid)` | ano | is (not) null (přihlášený); workers.owner_id (prostor) ×2; workers.user_id (aktér) |
| `company_groups()` | ano | worker_groups.owner_id (prostor) |
| `company_mcp_clients()` | ano | workers.owner_id (prostor) |
| `company_remove_worker(_worker_id uuid, _assignee uuid)` | ano | is (not) null (přihlášený); workers.owner_id (prostor) ×3; workspace_read_only(_owner) (prostor); is_workspace_member(_owner) (prostor); deal_assignees.created_by (aktér); deals.user_id (prostor) ×2; crm_tasks.user_id (prostor); worker_tasks.owner_id (prostor) |
| `company_visible_worker_ids_in(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor); workers.owner_id (prostor); ?.user_id (nejasné) |
| `company_worker_impact(_worker_id uuid)` | ano | workers.owner_id (prostor) |
| `contact_email_lookups_enqueue(_space uuid, _contact_ids uuid[], _origin text)` | ano | is (not) null (přihlášený); _space (prostor); contact_email_lookups.requested_by (aktér) |
| `contact_email_lookups_scope_own()` · trigger na contact_email_lookups | ano | is (not) null (přihlášený); new.user_id (contact_email_lookups) (prostor) |
| `contact_table_entries_scope_guard()` · trigger na contact_table_entries | ano | is (not) null (přihlášený); new.user_id (contact_table_entries) (prostor); memberships.user_id (aktér) |
| `contacts_assign(_space uuid, _contacts uuid[], _people uuid[])` | ano | is (not) null (přihlášený); _space (prostor); contact_assignees.assigned_by (aktér); contacts_assigned_notify(_actor) (aktér) |
| `contacts_assign_next(_space uuid, _person uuid, _table uuid, _count integer)` | ano | is (not) null (přihlášený); _space (prostor) |
| `contacts_import(_space uuid, _rows jsonb, _table uuid, _owner uuid, _assignees uuid[])` | ano | is (not) null (přihlášený); _space (prostor) ×2; _owner (prostor) ×2; contacts.created_by (aktér); contact_assignees.assigned_by (aktér); contacts_assigned_notify(_actor) (aktér) |
| `contacts_owner_guard()` · trigger na contacts | ano | is (not) null (přihlášený) ×2; new.user_id (contacts) (prostor) ×2; new.owner_id (contacts) (aktér) ×2; contact_person_ok(_person) (aktér) |
| `contacts_pick(_space uuid, _table uuid, _city text, _tag text, _unclaimed boolean, _limit integer)` | ano | is (not) null (přihlášený); _space (prostor) |
| `contacts_set_owner(_space uuid, _contacts uuid[], _owner uuid)` | ano | is (not) null (přihlášený); _space (prostor) |
| `contacts_unassign(_space uuid, _contacts uuid[], _people uuid[])` | ano | is (not) null (přihlášený); _space (prostor) |
| `create_invoice_from_deal(_deal_id uuid)` | ne | user_settings.user_id (prostor) |
| `crm_task_editable(_owner uuid, _deal uuid, _contact uuid)` | ne | _owner (prostor) |
| `crm_task_target_visible(_owner uuid, _deal uuid, _contact uuid)` | ano | _owner (prostor); deal_assignees.assignee_id (aktér) |
| `crm_tasks_permission_guard()` · trigger na crm_tasks | ne | new.user_id (crm_tasks) (prostor); new.assignee_id (crm_tasks) (aktér) |
| `current_plan(_user_id uuid)` | ano | is (not) null (přihlášený); _user_id = the space of the plan (prostor) |
| `dashboard_context(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor); ?.user_id (nejasné) |
| `deal_contacts_mine(_deal uuid, _assignee uuid)` | ano | is (not) null (přihlášený); _assignee (aktér); deal_assignees.assignee_id (aktér); contacts.user_id (prostor); contact_assignees.assignee_id (aktér) |
| `deal_entry_writable(_deal uuid)` | ano | deals.user_id (prostor) |
| `deal_set_assignees(_deal uuid, _assignees uuid[])` | ne | _space (prostor) |
| `deals_permission_guard()` · trigger na deals | ne | new.user_id (deals) (prostor) |
| `default_space_id()` | ano | memberships.user_id (aktér); own space as the default (prostor) |
| `evaluate_achievements()` | ano | is (not) null (přihlášený); current_workspace_id() (prostor); profiles.id (aktér); game_evaluate_achievements(_uid) (aktér); game_timezone(_uid) (aktér) |
| `feedback_status()` | ano | is (not) null (přihlášený); app_sessions.user_id (aktér) ×3; profiles.id (aktér); deals.created_by (aktér); tasks.created_by (aktér); tasks.user_id (prostor); contacts.created_by (aktér); notes.user_id (aktér); ?.user_id (nejasné) |
| `game_state()` | ano | is (not) null (přihlášený); profiles.id (aktér); game_timezone(_uid) (aktér); ?.user_id (nejasné); game_streak(_uid) (aktér); unlocks.user_id (aktér) ×2; milestones.user_id (prostor) |
| `has_permission(_owner uuid, _section text, _action text)` | ano | is (not) null (přihlášený); _owner (prostor); memberships.user_id (aktér) |
| `has_section_access(_owner uuid, _section text, _level text)` | ano | is (not) null (přihlášený); _owner (prostor); memberships.user_id (aktér) |
| `industry_insights()` | ano | is (not) null (přihlášený); unlocks.user_id (aktér) ×2; _ws (prostor); profiles.id (aktér) |
| `is_space_member(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor); memberships.user_id (aktér) |
| `is_space_owner(_space uuid)` | ano | _space (prostor) |
| `is_workspace_member(_owner uuid, _user uuid)` | ano | is (not) null (přihlášený); _owner (prostor) |
| `jarvis_notes(_query text, _body_chars integer, _space uuid)` | ano | is (not) null (přihlášený); note_roles_of(_user) (aktér); notes.user_id (aktér) ×3; note_dismissals.user_id (aktér); note_links.user_id (prostor); milestones.user_id (prostor); live.user_id (nejasné) |
| `mcp_space_open(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor); workers.user_id (aktér) |
| `meetings_daily(_from date, _to date, _timezone text, _actor uuid)` | ne | current_workspace_id() (prostor); other (nejasné) |
| `member_spaces()` | ano | is (not) null (přihlášený); own space in a list (prostor); memberships.user_id (aktér) |
| `milestone_can_edit(_milestone uuid)` | ano | is (not) null (přihlášený); milestones.user_id (prostor); milestone_reach_of(_user) (aktér) |
| `milestone_my_role(_milestone uuid)` | ano | milestone_reach_of(_user) (aktér); milestones.user_id (prostor) ×2; milestones.created_by (aktér) ×2; is (not) null (přihlášený) |
| `milestone_share_remove(_milestone uuid, _share uuid)` | ano | is (not) null (přihlášený); milestones.user_id (prostor); milestones.created_by (aktér) |
| `milestone_share_set(_milestone uuid, _target_kind text, _target uuid, _role text)` | ano | is (not) null (přihlášený); milestones.user_id (prostor); milestones.created_by (aktér); milestone_shares.created_by (aktér) |
| `move_task(_task_id uuid, _parent_id uuid, _position integer)` | ne | is (not) null (přihlášený); tasks.user_id (prostor) |
| `my_spaces()` | ano | own space in a list (prostor); profiles.id (aktér); memberships.user_id (aktér) |
| `note_access_list(_note uuid, _folder uuid)` | ano | is (not) null (přihlášený); _owner (prostor); note_folder_roles_of(_user) (aktér) |
| `note_people(_note uuid, _folder uuid)` | ano | is (not) null (přihlášený); _owner (prostor); note_folder_roles_of(_user) (aktér) |
| `note_share_remove(_share uuid)` | ano | is (not) null (přihlášený); _owner (prostor); _row.created_by (aktér) |
| `note_share_set(_note uuid, _folder uuid, _target_kind text, _target uuid, _role text, _can_reshare boolean)` | ano | is (not) null (přihlášený); _owner (prostor); note_folder_roles_of(_user) (aktér); _target (nejasné); _existing.created_by (aktér); note_shares.created_by (aktér); ?.u (nejasné); account_notifications.actor_id (aktér) |
| `notes_keep_version()` · trigger na notes | ano | own space in a list (prostor); = any (…) (nejasné); other (nejasné); _last.saved_by (aktér); note_versions.saved_by (aktér) ×2 |
| `owned_spaces()` | ano | is (not) null (přihlášený); own space in a list (prostor) |
| `permitted_spaces(_section text, _action text)` | ano | is (not) null (přihlášený); own space in a list (prostor); memberships.user_id (aktér) |
| `presence_people()` | ano | own space in a list (prostor); is (not) null (přihlášený); memberships.user_id (aktér); presence_shown(_user) (aktér) |
| `prospecting_daily_seconds(_from date, _to date, _timezone text, _actor uuid)` | ne | current_workspace_id() (prostor); other (nejasné) |
| `record_worker_payment(_worker_id uuid, _amount numeric, _paid_at timestamp with time zone, _note text)` | ano | is (not) null (přihlášený); workers.owner_id (prostor); user_settings.user_id (prostor); worker_payments.owner_id (prostor) |
| `replace_reward_rules(_rules jsonb)` | ne | is (not) null (přihlášený); reward_rules.owner_id (prostor) ×2 |
| `reward_can_manage(_space uuid, _worker uuid)` | ano | is (not) null (přihlášený); _space (prostor) ×2; workers.user_id (aktér) |
| `reward_history(_worker uuid, _days integer)` | ano | _space (prostor) |
| `reward_manager_in(_space uuid)` | ano | is (not) null (přihlášený); _space (prostor) |
| `reward_set_price(_source_kind text, _source_id uuid, _amount numeric, _currency text, _worker_id uuid)` | ano | is (not) null (přihlášený); worker_tasks.user_id (aktér); _space (prostor) ×2; deals.created_by (aktér); deal_assignees.assignee_id (aktér) |
| `scope_deal_visible(_deal uuid, _space uuid, _assignee uuid, _stage uuid)` | ano | _space (prostor); _assignee (aktér); deal_assignees.assignee_id (aktér) |
| `section_access_approve(_worker uuid, _section text)` | ano | is (not) null (přihlášený); ?.owner_id (prostor); worker_permission_grants.owner_id (prostor); account_notifications.user_id (aktér); account_notifications.space_id (prostor); account_notifications.actor_id (aktér) |
| `section_access_request(_section text)` | ano | is (not) null (přihlášený); _space (prostor); ?.user_id (nejasné); account_notifications.actor_id (aktér) |
| `section_spaces(_section text, _level text)` | ano | is (not) null (přihlášený); own space in a list (prostor); memberships.user_id (aktér) |
| `settle_idle_work_sessions()` | ano | is (not) null (přihlášený); workers.owner_id (prostor); workers.user_id (aktér) |
| `task_comment_resolve(_comment uuid, _resolved boolean)` | ano | is (not) null (přihlášený); task_visible_to(_user) (aktér); task_comments.author_id (aktér); _facts.assignee (nejasné); task_comments.space_id (prostor); other (nejasné) |
| `task_dependency_remove(_id uuid)` | ano | is (not) null (přihlášený); task_dependencies.space_id (prostor) |
| `task_editable(_kind text, _id uuid)` | ano | is (not) null (přihlášený); _space (prostor) ×3; _assignee (aktér) ×2 |
| `tasks_assignee_guard()` · trigger na tasks | ne | new.assigned_by (tasks) (aktér); other (nejasné); is (not) null (přihlášený); new.user_id (tasks) (prostor); old.assignee_id (tasks) (aktér) |
| `theme_available(_theme text)` | ano | current_workspace_id() (prostor); profiles.id (aktér); unlocks.user_id (aktér); xp_events.user_id (aktér) |
| `trash_may_delete(_kind text, _id uuid)` | ano | is (not) null (přihlášený); _space (prostor) ×2; _assignee (aktér) |
| `tutorial_delete_demo()` | ano | is (not) null (přihlášený); current_workspace_id() (prostor); hashtext(… #1) (nejasné); deals.user_id (prostor) ×2; contacts.user_id (prostor) ×2; invoices.user_id (prostor); calendar_events.user_id (prostor); tasks.user_id (prostor) ×3; milestones.user_id (prostor); notes.user_id (aktér) |
| `tutorial_seed_demo(_payload jsonb)` | ano | is (not) null (přihlášený); current_workspace_id() (prostor); hashtext(… #1) (nejasné); contacts.user_id (prostor) ×3; deals.user_id (prostor) ×3; milestones.user_id (prostor) ×4; notes.user_id (aktér) ×2; ?.user_id (nejasné) ×2; deals.created_by (aktér); deals.assignee_id (aktér); tasks.user_id (prostor) ×2; crm_tasks.user_id (prostor); crm_tasks.assignee_id (aktér); crm_tasks.created_by (aktér); calendar_events.user_id (prostor); calendar_events.actor_id (aktér) |
| `tutorial_worker_space()` | ano | is (not) null (přihlášený); _space (prostor); memberships.user_id (aktér) |
| `work_seconds_for_day(_worker_id uuid, _day date, _timezone text)` | ne | work_sessions.owner_id (prostor) |
| `worker_document_object_access(_name text, _write boolean)` | ano | workers.owner_id (prostor) |
| `worker_invite_respond_code(_code text, _accept boolean)` | ano | is (not) null (přihlášený); ?.id (nejasné); worker_invites.owner_id (prostor); worker_invites.invitee_id (aktér) ×2 |
| `worker_month_stats(_month_start date, _timezone text)` | ne | workers.owner_id (prostor); workers.user_id (aktér) |
| `worker_seats(_owner uuid)` | ano | is (not) null (přihlášený); _owner (prostor) |
| `worker_tasks_guard()` · trigger na worker_tasks | ne | old.owner_id (worker_tasks) (prostor) |

## Funkce projít ručně

| Funkce | Definer | auth.uid() jako |
|---|---|---|
| `admin_guide_faq_save(_id uuid, _question text, _answer jsonb, _published boolean, _ip_hash text)` | ano | other (nejasné); admin_audit.user_id (aktér) |
| `admin_invite_accept(_token_hash text, _ip_hash text)` | ano | is (not) null (přihlášený); has_role(…) (aktér); admin_invites.accepted_by (aktér); user_roles.user_id (aktér); admin_audit.user_id (aktér); jsonb_build_object(… #2) (nejasné) |
| `admin_invite_claim(_token_hash text)` | ano | is (not) null (přihlášený); has_role(…) (aktér); admin_invites.claimed_by (aktér) ×2; admin_audit.user_id (aktér); jsonb_build_object(… #2) (nejasné) |
| `admin_partner_payout_set_status(_id uuid, _status text, _ip_hash text)` | ano | other (nejasné) ×2; admin_audit.user_id (aktér) |
| `admin_session_touch(_activity boolean)` | ano | is (not) null (přihlášený); has_role(…) (aktér) ×2; ?.user_id (nejasné); admin_sessions.user_id (aktér) ×2; admin_trusted_devices.user_id (aktér); jsonb_build_object(… #4) (nejasné) |
| `calendar_events_share_guard()` · trigger na calendar_events | ne | new.calendar_owner_id (calendar_events) (aktér); other (nejasné) |
| `calendar_people_busy(_space uuid, _people uuid[], _from timestamp with time zone, _to timestamp with time zone)` | ano | is (not) null (přihlášený); asked.person (nejasné) ×2; calendar_share_levels_of(_viewer) (aktér) |
| `calendar_share_request_create(_space uuid, _to uuid, _level text, _message text)` | ano | is (not) null (přihlášený); _to (nejasné); calendar_share_levels_of(_viewer) (aktér); calendar_share_requests.user_id (aktér) ×4; account_notifications.actor_id (aktér) |
| `calendar_visible_people(_space uuid)` | ano | ?.user_id (nejasné); calendar_share_levels_of(_viewer) (aktér); is (not) null (přihlášený) |
| `contact_is_mine(_contact uuid, _owner uuid)` | ano | is (not) null (přihlášený); other (nejasné); contact_assignees.assignee_id (aktér); deals.assignee_id (aktér); deal_assignees.assignee_id (aktér) |
| `crm_tasks_guard()` · trigger na crm_tasks | ne | new.created_by (crm_tasks) (aktér); new.completed_by (crm_tasks) (aktér); other (nejasné) |
| `note_collab_save(_note uuid, _base integer, _ydoc bytea, _kind text, _title text, _content jsonb, _content_text text, _authors uuid[])` | ano | is (not) null (přihlášený); unnest.a (nejasné); = any (…) (nejasné); other (nejasné) |
| `reward_review(_ids uuid[], _action text)` | ano | other (nejasné) |
| `stamp_actor()` · trigger na calendar_events, contact_activities, deals | ne | jsonb_build_object(… #2) (nejasné) |
| `tasks_before_status_change()` · trigger na tasks | ne | new.completed_by (tasks) (aktér); other (nejasné) |
| `trash_restore_record(_kind text, _id uuid)` | ano | is (not) null (přihlášený); ?.user_id (nejasné) |
| `tutorial_delete_worker_demo()` | ano | hashtext(… #1) (nejasné); tutorial_demo_rows.user_id (aktér) ×8; notes.user_id (aktér) |
| `tutorial_seed_worker_demo(_payload jsonb)` | ano | hashtext(… #1) (nejasné); tutorial_demo_rows.user_id (aktér) ×11; contacts.created_by (aktér); deals.created_by (aktér); deals.assignee_id (aktér); crm_tasks.assignee_id (aktér); crm_tasks.created_by (aktér); calendar_events.actor_id (aktér); notes.user_id (aktér) |
| `user_today(_user_id uuid)` | ano | is (not) null (přihlášený); _user_id (user_settings) (nejasné) |
| `username_suggestions(_wanted text)` | ano | is (not) null (přihlášený); profiles.id (aktér); username_taken(… #2) (nejasné) ×2 |
| `work_status(_timezone text)` | ano | is (not) null (přihlášený); ?.user_id (nejasné) |

## Funkce jen s aktérem nebo přihlášeným (nechat)

| Funkce | Definer | auth.uid() jako |
|---|---|---|
| `account_notifications_read()` | ano | is (not) null (přihlášený); account_notifications.user_id (aktér) |
| `activity_add(_space uuid, _verb text, _kind text, _object uuid, _summary jsonb)` | ano | is (not) null (přihlášený); activity_log.actor_id (aktér) |
| `activity_daily(_space uuid, _from timestamp with time zone, _until timestamp with time zone, _tz text, _actors uuid[])` | ano | is (not) null (přihlášený) |
| `activity_feed(_space uuid, _from timestamp with time zone, _until timestamp with time zone, _actors uuid[], _kinds text[], _before timestamp with time zone, _limit integer)` | ano | is (not) null (přihlášený) |
| `activity_mcp_grant()` | ano | is (not) null (přihlášený); mcp_grants.user_id (aktér) |
| `add_interested_contact_table()` | ano | is (not) null (přihlášený) |
| `admin_guide_faq_delete(_id uuid, _ip_hash text)` | ano | admin_audit.user_id (aktér) |
| `admin_invite_create(_token_hash text, _email text, _note text, _ip_hash text, _level text)` | ano | admin_invites.created_by (aktér); admin_audit.user_id (aktér) |
| `admin_invite_revoke(_id uuid, _ip_hash text)` | ano | admin_audit.user_id (aktér) |
| `admin_plan_catalog_discard_draft(_ip_hash text)` | ano | admin_audit.user_id (aktér) |
| `admin_plan_catalog_publish(_payload jsonb, _expected uuid, _ip_hash text)` | ano | plan_catalog_versions.published_by (aktér); admin_audit.user_id (aktér) |
| `admin_plan_catalog_publish_full(_payload jsonb, _add_ons jsonb, _expected uuid, _ip_hash text)` | ano | plan_catalog_versions.published_by (aktér); admin_audit.user_id (aktér) |
| `admin_plan_catalog_restore(_version uuid, _expected uuid, _ip_hash text)` | ano | plan_catalog_versions.created_by (aktér); plan_catalog_versions.published_by (aktér); admin_audit.user_id (aktér) |
| `admin_plan_catalog_save_draft(_payload jsonb, _ip_hash text)` | ano | plan_catalog_versions.created_by (aktér); admin_audit.user_id (aktér) |
| `admin_plan_catalog_save_draft_full(_payload jsonb, _add_ons jsonb, _ip_hash text)` | ano | plan_catalog_versions.created_by (aktér); admin_audit.user_id (aktér) |
| `admin_promo_code_save(_id uuid, _code text, _partner_name text, _partner_email text, _partner_note text, _kind text, _benefit text, _benefit_value integer, _commission_percent numeric, _max_uses integer, _valid_from timestamp with time zone, _valid_to timestamp with time zone, _active boolean, _ip_hash text)` | ano | promo_codes.created_by (aktér); admin_audit.user_id (aktér) |
| `admin_promo_code_set_active(_id uuid, _active boolean, _ip_hash text)` | ano | admin_audit.user_id (aktér) |
| `admin_remove(_user_id uuid, _ip_hash text)` | ano | _user_id (aktér); admin_audit.user_id (aktér) |
| `admin_sensitive_requires_code()` · trigger na partner_payouts, plan_catalog_versions | ne | is (not) null (přihlášený) |
| `admin_session_end()` | ano | is (not) null (přihlášený); admin_sessions.user_id (aktér) |
| `admin_set_ai_user_cap(_user_id uuid, _cap_usd numeric, _blocked boolean, _ip_hash text)` | ano | ai_user_caps.updated_by (aktér); admin_audit.user_id (aktér) |
| `admin_set_app_setting(_key text, _value jsonb, _ip_hash text)` | ano | app_settings.updated_by (aktér); admin_audit.user_id (aktér) |
| `admin_set_level(_user_id uuid, _level text, _ip_hash text)` | ano | _user_id (aktér); admin_audit.user_id (aktér) |
| `admin_set_trusted_devices(_enabled boolean, _ip_hash text)` | ano | app_settings.updated_by (aktér); admin_audit.user_id (aktér) |
| `admin_subscription_set(_user_id uuid, _plan_key text, _billing text, _status text, _period_end timestamp with time zone, _cancel_at_period_end boolean, _ip_hash text)` | ano | admin_audit.user_id (aktér) |
| `admin_tracked_link_create(_channel text, _campaign text, _content text, _target text, _ip_hash text)` | ano | tracked_link_create(_by) (aktér) |
| `admin_trusted_device_revoke(_id uuid, _ip_hash text)` | ano | admin_trusted_devices.user_id (aktér); admin_audit.user_id (aktér) |
| `app_overview()` | ano | has_role(…) (aktér) |
| `booking_notification_labels(_ids uuid[])` | ano | bookings.host_user_id (aktér); account_notifications.user_id (aktér) |
| `calendar_invite_respond(_event uuid, _accept boolean)` | ano | is (not) null (přihlášený); calendar_event_attendees.user_id (aktér) |
| `calendar_my_sources()` | ano | calendar_person_sources(_person) (aktér); is (not) null (přihlášený) |
| `calendar_notification_labels(_ids uuid[])` | ano | calendar_event_attendees.user_id (aktér) ×2; account_notifications.user_id (aktér) |
| `calendar_requests_waiting(_user uuid)` | ano | _user (aktér) |
| `calendar_share_remove(_share uuid)` | ano | is (not) null (přihlášený); calendar_shares.user_id (aktér) |
| `calendar_share_requests_list(_space uuid)` | ano | calendar_share_requests.to_user_id (aktér) ×5; calendar_share_requests.user_id (aktér) ×2; is (not) null (přihlášený) |
| `calendar_shared_events(_space uuid, _from timestamp with time zone, _to timestamp with time zone)` | ano | is (not) null (přihlášený); calendar_event_attendees.user_id (aktér) ×2; calendar_share_levels_of(_viewer) (aktér); best.actor_id (aktér) |
| `chat_typing_topic_allowed(_topic text, _send boolean)` | ano | is (not) null (přihlášený); presence_shown(_user) (aktér) |
| `company_set_group_member(_worker_id uuid, _group_id uuid, _member boolean)` | ano | is (not) null (přihlášený) |
| `company_update_worker(_worker_id uuid, _patch jsonb)` | ano | is (not) null (přihlášený); workers.user_id (aktér) |
| `company_worker(_worker_id uuid)` | ano | workers.user_id (aktér) |
| `contact_in_scope(_contact uuid, _created_by uuid, _tables uuid[])` | ano | _created_by (aktér) |
| `contact_owner_name(_space uuid, _owner uuid)` | ano | is_workspace_member(_user) (aktér) |
| `contacts_created_by_guard()` · trigger na contacts | ne | new.created_by (contacts) (aktér) |
| `crm_task_assignees()` | ano | is (not) null (přihlášený) ×2 |
| `current_workspace_id()` | ano | is (not) null (přihlášený) |
| `custom_theme_by_code(_code text)` | ano | is (not) null (přihlášený); custom_themes.user_id (aktér); memberships.user_id (aktér) |
| `custom_themes_allowed()` | ano | is (not) null (přihlášený); plan_allows_custom_themes(_account) (aktér) |
| `custom_themes_guard()` · trigger na custom_themes | ne | is (not) null (přihlášený); new.user_id (custom_themes) (aktér) |
| `dashboard_defaults_stamp()` · trigger na dashboard_defaults | ne | new.updated_by (dashboard_defaults) (aktér) |
| `dashboard_layouts_guard()` · trigger na dashboard_layouts | ne | is (not) null (přihlášený); new.user_id (dashboard_layouts) (aktér) |
| `deal_assignees_guard()` · trigger na deal_assignees | ne | new.created_by (deal_assignees) (aktér) |
| `deal_contacts_guard()` · trigger na deal_contacts | ne | new.created_by (deal_contacts) (aktér) |
| `deal_entry_notify_mentions()` · trigger na contact_activities | ano | is (not) null (přihlášený); _person (aktér); account_notifications.actor_id (aktér) |
| `deal_notification_labels(_ids uuid[])` | ano | account_notifications.user_id (aktér) |
| `deals_log_events()` · trigger na deals | ano | deal_events.actor_id (aktér) ×3 |
| `deals_sync_assignees()` · trigger na deals | ano | deal_assignees.created_by (aktér) |
| `deals_sync_contacts()` · trigger na deals | ano | deal_contacts.created_by (aktér) |
| `deals_sync_deadline()` · trigger na deals | ano | calendar_events.actor_id (aktér) |
| `enforce_workspace_writable()` · trigger na attachments, availability_overrides, availability_rules, calendar_events, chat_channels, chat_messages, contact_activities, contact_assignees, contact_email_lookups, contact_table_entries, contact_table_fields, contact_table_moves, contact_tables, contacts, crm_tasks, deal_assignees, deal_attachments, deal_contacts, deals, event_types, finance_plan_cells, finance_plan_months, finance_plan_rows, grady_actions, invoices, meeting_surveys, milestone_shares, milestones, note_links, offer_profiles, offers, pipeline_stages, price_list_items, price_lists, prospecting_segments, recurring_payments, reward_drafts, reward_entries, reward_payouts, reward_plan_rules, reward_plans, reward_rules, sales_analyses, scheduler_profiles, task_attachments, task_comments, task_dependencies, task_links, tasks, transactions, work_sessions, worker_documents, worker_earnings, worker_group_members, worker_groups, worker_invites, worker_payments, worker_permissions, worker_tasks, workers | ano | is (not) null (přihlášený) |
| `event_types_guard()` · trigger na event_types | ano | is (not) null (přihlášený); new.user_id (event_types) (aktér) |
| `finance_plan_months_guard()` · trigger na finance_plan_months | ne | new.created_by (finance_plan_months) (aktér) |
| `finance_plan_write_month(_space uuid, _month text, _opening numeric, _reserve numeric, _currency text, _rows jsonb, _replace boolean)` | ne | is (not) null (přihlášený) |
| `global_search(_query text, _phone_patterns text[], _amount numeric, _kinds text[], _limit integer)` | ne | is (not) null (přihlášený) |
| `import_generated_contacts(_places jsonb, _limit integer, _country text, _industry text)` | ne | is (not) null (přihlášený) |
| `is_deal_assignee(_deal uuid)` | ano | deal_assignees.assignee_id (aktér) |
| `link_deal_to_booked_meeting(_deal_id uuid)` | ano | is (not) null (přihlášený) |
| `mcp_space_settings_stamp()` · trigger na mcp_space_settings | ne | new.updated_by (mcp_space_settings) (aktér) |
| `milestone_access_list(_milestone uuid)` | ano | is (not) null (přihlášený) |
| `milestone_assigned()` | ano | is (not) null (přihlášený); task_assigned_of(_user) (aktér) |
| `milestone_reach(_level text)` | ano | is (not) null (přihlášený); milestone_reach_of(_user) (aktér) |
| `milestones_sharing_guard()` · trigger na milestones | ano | is (not) null (přihlášený); new.created_by (milestones) (aktér) |
| `move_contact(_contact_id uuid, _to_table_id uuid, _answers jsonb)` | ano | is (not) null (přihlášený); contact_table_moves.actor_id (aktér); contact_activities.actor_id (aktér); calendar_events.actor_id (aktér) |
| `my_worker_ids()` | ano | memberships.user_id (aktér) |
| `my_worker_invites(_user uuid)` | ano | worker_invites.invitee_id (aktér) |
| `note_collab_topic_allowed(_topic text, _send boolean)` | ano | is (not) null (přihlášený) |
| `note_folder_writable(_folder uuid, _space uuid)` | ano | note_folders.user_id (aktér); note_folder_roles_of(_user) (aktér) |
| `note_folders_guard()` · trigger na note_folders | ano | new.user_id (note_folders) (aktér); is (not) null (přihlášený) |
| `note_folders_list(_space uuid)` | ano | note_folder_roles_of(_user) (aktér); note_folders.user_id (aktér) ×2 |
| `note_my_folder_roles()` | ano | note_folder_roles_of(_user) (aktér); is (not) null (přihlášený) |
| `note_my_roles()` | ano | note_roles_of(_user) (aktér); is (not) null (přihlášený) |
| `note_notification_labels(_ids uuid[])` | ano | note_folders.user_id (aktér); note_folder_roles_of(_user) (aktér); account_notifications.user_id (aktér) |
| `note_role(_note uuid)` | ano | notes.user_id (aktér) ×3; note_dismissals.user_id (aktér); note_roles_of(_user) (aktér); is (not) null (přihlášený) |
| `notes_enforce_writable()` · trigger na note_folders, note_shares, notes | ano | is (not) null (přihlášený) |
| `notes_guard()` · trigger na notes | ne | is (not) null (přihlášený) ×3; old.user_id (notes) (aktér) |
| `notes_list(_space uuid)` | ano | note_roles_of(_user) (aktér); notes.user_id (aktér) ×4; note_dismissals.user_id (aktér) |
| `offer_count(_deal uuid)` | ano | is (not) null (přihlášený) |
| `offer_new_version(_offer uuid)` | ano | is (not) null (přihlášený); offers.created_by (aktér) |
| `offer_notification_labels(_ids uuid[])` | ano | account_notifications.user_id (aktér) |
| `offer_refs_ok(_space uuid, _deal uuid, _contact uuid)` | ano | is (not) null (přihlášený); contact_person_ok(_person) (aktér) |
| `offer_require_sender(_offer offers)` | ano | is (not) null (přihlášený) |
| `offer_snapshot(_space uuid)` | ano | is (not) null (přihlášený); contact_person_ok(_person) (aktér) |
| `offers_guard()` · trigger na offers | ne | new.created_by (offers) (aktér) |
| `pause_prospecting()` | ano | prospecting_segments.actor_id (aktér) |
| `pause_work_session(_worker_id uuid)` | ano | workers.user_id (aktér) |
| `presence_topic_allowed(_topic text)` | ano | is (not) null (přihlášený); presence_shown(_user) (aktér) |
| `presence_touch(_leaving boolean)` | ano | is (not) null (přihlášený); presence_shown(_user) (aktér); presence_last_seen.user_id (aktér) |
| `price_lists_guard()` · trigger na price_lists | ne | new.created_by (price_lists) (aktér) |
| `profiles_username_guard()` · trigger na profiles | ano | is (not) null (přihlášený) |
| `prospecting_record(_timezone text)` | ano | is (not) null (přihlášený); prospecting_daily_seconds(_actor) (aktér) |
| `prospecting_seconds_for_day(_day date, _timezone text)` | ne | prospecting_segments.actor_id (aktér) |
| `prospecting_status(_timezone text)` | ano | is (not) null (přihlášený); prospecting_segments.actor_id (aktér) |
| `remove_contact_table(_table_id uuid, _move_to uuid)` | ano | contact_table_moves.actor_id (aktér) |
| `reward_add_manual(_worker_id uuid, _amount numeric, _currency text, _occurred_on date, _note text, _source_kind text, _source_id uuid)` | ano | reward_entries.approved_by (aktér) |
| `reward_on_invoice()` · trigger na invoices | ano | reward_fire_people(_actor) (aktér) ×2 |
| `reward_plans_guard()` · trigger na reward_plans | ne | new.created_by (reward_plans) (aktér) |
| `scheduler_handle_available(_handle text, _profile uuid)` | ano | is (not) null (přihlášený) |
| `scheduler_profiles_guard()` · trigger na scheduler_profiles | ne | is (not) null (přihlášený); new.user_id (scheduler_profiles) (aktér) |
| `scheduler_types_limit(_space uuid)` | ano | is (not) null (přihlášený) |
| `scope_contact_spaces()` | ano | memberships.user_id (aktér) |
| `scope_contact_tables()` | ano | memberships.user_id (aktér) |
| `scope_own_contact_spaces()` | ano | memberships.user_id (aktér) |
| `scope_reachable_tables()` | ano | memberships.user_id (aktér) |
| `scope_stage_spaces()` | ano | memberships.user_id (aktér) |
| `scope_stages()` | ano | memberships.user_id (aktér) |
| `scope_table_spaces()` | ano | memberships.user_id (aktér) |
| `search_matches(_kind text, _q text, _phones text[], _amount_digits text, _limit integer)` | ano | _uid (aktér) ×7 |
| `search_notes(_query text, _limit integer, _space uuid)` | ano | is (not) null (přihlášený); notes.user_id (aktér) ×3; note_roles_of(_user) (aktér); note_dismissals.user_id (aktér) |
| `space_leave(_space uuid)` | ano | is (not) null (přihlášený); workers.user_id (aktér); memberships.user_id (aktér) |
| `stamp_created_via()` · trigger na calendar_events, contact_activities, contacts, crm_tasks, deals, notes, tasks, worker_tasks | ano | is (not) null (přihlášený) |
| `start_prospecting()` | ano | is (not) null (přihlášený); prospecting_segments.actor_id (aktér) ×2 |
| `start_work_session(_worker_id uuid)` | ano | workers.user_id (aktér) |
| `task_assignee_valid(_space uuid, _user uuid)` | ano | is (not) null (přihlášený) |
| `task_assignment_notify()` · trigger na crm_tasks, tasks, worker_tasks | ano | is (not) null (přihlášený) |
| `task_badges(_kind text, _ids uuid[])` | ne | task_reads.user_id (aktér); crm_tasks.author_id (aktér) |
| `task_comments_guard()` · trigger na task_comments | ne | is (not) null (přihlášený) ×2; new.author_id (task_comments) (aktér) |
| `task_comments_notify()` · trigger na task_comments | ano | is (not) null (přihlášený) |
| `task_comments_resolve_all(_kind text, _id uuid)` | ano | is (not) null (přihlášený); task_visible_to(_user) (aktér) |
| `task_dependency_set(_blocker_kind text, _blocker uuid, _blocked_kind text, _blocked uuid)` | ano | is (not) null (přihlášený); task_visible_to(_user) (aktér) ×2; task_dependencies.created_by (aktér) |
| `task_items_guard()` · trigger na task_attachments, task_links | ne | is (not) null (přihlášený) ×2; new.created_by (task_attachments, task_links) (aktér) |
| `task_mark_seen(_kind text, _id uuid)` | ne | task_reads.user_id (aktér); is (not) null (přihlášený) |
| `task_mine()` | ano | is (not) null (přihlášený); task_assigned_of(_user) (aktér) |
| `task_notification_labels(_ids uuid[])` | ano | task_visible_to(_user) (aktér); account_notifications.user_id (aktér) |
| `task_notify(_user uuid, _kind text, _task_kind text, _task_id uuid, _comment uuid, _dedupe text)` | ano | is (not) null (přihlášený); _user (aktér); account_notifications.actor_id (aktér) |
| `task_open_blockers(_kind text, _id uuid)` | ano | is (not) null (přihlášený) |
| `task_reach()` | ano | is (not) null (přihlášený); task_assigned_of(_user) (aktér) |
| `task_relay_guard()` · trigger na crm_tasks, tasks | ano | is (not) null (přihlášený) |
| `task_relay_notify()` · trigger na crm_tasks, tasks | ano | is (not) null (přihlášený) |
| `task_space(_kind text, _id uuid)` | ano | is (not) null (přihlášený) |
| `task_unblocked_for_me(_space uuid, _since timestamp with time zone)` | ano | tasks.assignee_id (aktér); crm_tasks.assignee_id (aktér) |
| `task_viewers(_kind text, _id uuid)` | ano | is (not) null (přihlášený); task_visible_to(_user) (aktér) |
| `trash_mark_restored(_id uuid)` | ano | is (not) null (přihlášený); trash_items.user_id (aktér) |
| `trash_record(_kind text, _id uuid)` | ano | is (not) null (přihlášený); deals.deleted_by (aktér); contacts.deleted_by (aktér); trash_items.user_id (aktér) |
| `user_settings_deal_stage_guard()` · trigger na user_settings | ano | is (not) null (přihlášený) |
| `username_available(_username text)` | ano | profiles.id (aktér); username_reservations.user_id (aktér) |
| `worker_avatar_writable(_name text)` | ano | workers.user_id (aktér) |
| `worker_documents_guard()` · trigger na worker_documents | ne | new.uploaded_by (worker_documents) (aktér) |
| `worker_documents_own(_worker_id uuid)` | ano | workers.user_id (aktér) |
| `worker_invite_respond(_invite uuid, _accept boolean)` | ano | is (not) null (přihlášený); ?.invitee_id (aktér); workers.user_id (aktér) ×3; worker_invites.accepted_by (aktér) |
| `workers_manager_writable()` · trigger na workers | ano | is (not) null (přihlášený) |
