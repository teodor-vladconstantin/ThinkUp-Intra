-- Individual gamification leaderboards for school, county, zone and country.

create function gamification_period_bounds(p_period text)
returns table(start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = public as $$
  select
    case p_period
      when 'week' then date_trunc('week', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest'
      when 'month' then date_trunc('month', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest'
      else date_trunc('year', (now() at time zone 'Europe/Bucharest') - interval '8 months') at time zone 'Europe/Bucharest' + interval '8 months'
    end,
    now();
$$;

create function gamification_leaderboard(
  p_scope text,
  p_period text,
  p_limit int
)
returns table(
  rank bigint,
  profile_id text,
  full_name text,
  xp bigint,
  school_name text,
  is_me boolean
)
language sql stable security definer set search_path = public as $$
  with bounds as (
    select * from gamification_period_bounds(p_period)
  ),
  me as (
    select a.profile_id, a.school_id, s.county_code, c.zone_id
    from ambassadors a
    join schools s on s.id = a.school_id
    join counties c on c.code = s.county_code
    where a.active
      and a.profile_id = auth.jwt()->>'sub'
  ),
  eligible as (
    select
      a.profile_id,
      p.full_name,
      s.name as school_name,
      s.county_code,
      c.zone_id
    from ambassadors a
    join profiles p on p.clerk_id = a.profile_id
    join schools s on s.id = a.school_id
    join counties c on c.code = s.county_code
    where a.active and p.is_active
  ),
  scoped as (
    select e.*
    from eligible e
    where
      is_pn_dept()
      or exists (
        select 1
        from me m
        where
          (p_scope = 'school' and e.school_name = (select s.name from schools s where s.id = m.school_id))
          or (p_scope = 'county' and e.county_code = m.county_code)
          or (p_scope = 'zone' and e.zone_id = m.zone_id)
          or p_scope = 'country'
      )
  ),
  totals as (
    select
      s.profile_id,
      s.full_name,
      s.school_name,
      coalesce(sum(x.xp) filter (
        where x.created_at >= (select start_at from bounds)
          and x.created_at < (select end_at from bounds)
      ), 0)::bigint as xp
    from scoped s
    left join xp_events x on x.profile_id = s.profile_id
    group by s.profile_id, s.full_name, s.school_name
  ),
  ranked as (
    select
      t.*,
      row_number() over (order by xp desc, profile_id asc)::bigint as rank,
      t.profile_id = auth.jwt()->>'sub' as is_me
    from totals t
  ),
  my_rank as (
    select rank from ranked where is_me
  ),
  windowed as (
    select r.*
    from ranked r
    cross join lateral (
      select rank as my_rank from my_rank
      union all
      select null::bigint where not exists (select 1 from my_rank)
    ) mr
    where
      r.rank <= greatest(1, least(coalesce(p_limit, 10), 100))
      or r.is_me
      or (mr.my_rank is not null and r.rank between mr.my_rank - 3 and mr.my_rank + 3)
  )
  select rank, profile_id, full_name, xp, school_name, is_me
  from windowed
  order by rank;
$$;

revoke all on function gamification_period_bounds(text) from public, authenticated, anon;
grant execute on function gamification_leaderboard(text, text, int) to authenticated;
