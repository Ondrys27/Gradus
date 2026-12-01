-- =============================================================================
-- The menu one's own way (step 32.2)
--   * valid_nav_prefs() grows with the shape of nav-prefs.ts: `mode`
--     ("groups" | "custom"), `groupOrder` (the four groups in the person's
--     order), `groupNames` (groups the person renamed) and `custom` (one flat
--     list of section keys and dividers "|Name"), beside the `pinned`,
--     `hidden` and `order` of 30.9. The same check guards
--     user_settings.nav_prefs and worker_nav_defaults.prefs (32.1); both
--     constraints keep pointing at the function, so nothing is dropped.
--     The rules match parseNavPrefs() in src/components/layout/nav-prefs.ts.
-- Additive only: a function replaced in place, no data touched.
-- =============================================================================

create or replace function public.valid_nav_prefs(_p jsonb)
returns boolean
language sql
immutable
as $$
  select _p is not null
    and jsonb_typeof(_p) = 'object'
    and octet_length(_p::text) <= 4000
    -- Only the known keys.
    and not exists (
      select 1 from jsonb_each(_p) e
      where e.key not in ('pinned', 'hidden', 'order', 'mode', 'groupOrder', 'groupNames', 'custom')
    )
    -- Lists are arrays of short strings.
    and not exists (
      select 1 from jsonb_each(_p) e
      where e.key in ('pinned', 'hidden', 'order', 'groupOrder', 'custom')
        and (
          jsonb_typeof(e.value) <> 'array'
          or jsonb_array_length(e.value) > 40
          or exists (
            select 1 from jsonb_array_elements(e.value) v
            where jsonb_typeof(v) <> 'string' or char_length(v #>> '{}') > 30
          )
        )
    )
    -- The mode is one of two words.
    and (
      not (_p ? 'mode')
      or (jsonb_typeof(_p -> 'mode') = 'string' and (_p ->> 'mode') in ('groups', 'custom'))
    )
    -- Renamed groups: the four homes, each a short name.
    and (
      not (_p ? 'groupNames')
      or (
        jsonb_typeof(_p -> 'groupNames') = 'object'
        and not exists (
          select 1 from jsonb_each(_p -> 'groupNames') n
          where n.key not in ('today', 'sales', 'business', 'company')
             or jsonb_typeof(n.value) <> 'string'
             or char_length(n.value #>> '{}') > 30
        )
      )
    );
$$;

comment on function public.valid_nav_prefs(jsonb) is
  'Shape of a menu arrangement (user_settings.nav_prefs, worker_nav_defaults.prefs): pinned, hidden, order, mode, groupOrder, groupNames, custom; the same rules as parseNavPrefs() in nav-prefs.ts (32.2).';
