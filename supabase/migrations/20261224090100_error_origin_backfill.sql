-- =============================================================================
-- The origin of the errors recorded before step 32.4 (one-off, data only)
--
-- Until now the local dev server and the end-to-end tests wrote their errors
-- into the same log as production. Old rows had no environment: the version
-- tells it (the dev server records 'dev', a deployment its commit), the
-- tests' mock transport tells the tests. The origin then follows the same
-- rule as new rows (error_origin_of): the account (@gradus.local, internal),
-- a cron job or a webhook, nobody signed in, everyone else. Separate from
-- 20261224090000 so that one runs on its own; without this one the old rows
-- would only count as production errors of ordinary users.
-- =============================================================================

update public.error_events e
set environment = case
      when e.transport = 'mock' then 'test'
      when e.app_version is null or e.app_version = 'dev' then 'development'
      else 'production'
    end
where e.environment is null;

update public.error_events e
set origin = public.error_origin_of(
      e.user_id,
      e.environment,
      e.transport,
      case
        when e.source = 'cron' or e.page like '/api/cron/%' or e.page like '/api/stripe/webhook%'
          then 'system'
      end
    )
where e.origin is null;
