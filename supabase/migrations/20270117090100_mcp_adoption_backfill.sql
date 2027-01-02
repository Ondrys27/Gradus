-- Step 38.3: the history of the two daily metrics of the AI connection
-- (mcp_connected_share, mcp_used_share) in metrics_daily, from the day of the
-- first connection to yesterday, for the segments the nightly job keeps. The
-- connections reach back to the first grant, the calls as far as mcp_calls
-- keeps them (180 days). Only inserts and updates its own two metrics; the
-- nightly job takes over from here.
do $$
declare
  _tz text := public.metrics_timezone();
  _first date;
  _yesterday date := (now() at time zone _tz)::date - 1;
  _seg jsonb;
  _users uuid[];
  _day date;
  _key text;
  _v numeric;
begin
  select min((g.created_at at time zone _tz)::date) into _first from public.mcp_grants g;
  if _first is null or _first > _yesterday then
    return;
  end if;
  for _seg in select s from public.metric_precomputed_segments() s loop
    _users := public.metric_users(_tz, coalesce((_seg ->> 'internal')::boolean, false), _seg - 'internal');
    for _day in select d::date from generate_series(_first::timestamp, _yesterday::timestamp, interval '1 day') d loop
      foreach _key in array array['mcp_connected_share', 'mcp_used_share'] loop
        _v := public.metric_daily_value(_key, _day, _tz, _users, _seg ->> 'device');
        continue when _v is null;
        insert into public.metrics_daily (date, metric_key, segment, value, computed_at)
        values (_day, _key, _seg, _v, now())
        on conflict (metric_key, segment, date)
        do update set value = excluded.value, computed_at = excluded.computed_at;
      end loop;
    end loop;
  end loop;
end;
$$;
