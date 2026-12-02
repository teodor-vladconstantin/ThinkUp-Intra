-- Gamification foundation: append-only XP ledger and earned badge ledger.
-- Awarding is done only by security-definer triggers, never by authenticated clients.

create table xp_events (
  id uuid primary key default gen_random_uuid(),
  profile_id text not null references profiles(clerk_id),
  kind text not null check (kind in ('goal_progress', 'material', 'photo')),
  xp int not null check (xp > 0),
  source_id uuid,
  created_at timestamptz not null default now()
);
create index xp_events_profile_created_idx on xp_events(profile_id, created_at);
create index xp_events_created_idx on xp_events(created_at);

create table user_badges (
  profile_id text not null references profiles(clerk_id),
  key text not null,
  earned_at timestamptz not null default now(),
  primary key (profile_id, key)
);
create index user_badges_profile_idx on user_badges(profile_id);
create index user_badges_earned_idx on user_badges(earned_at);

alter table xp_events enable row level security;
alter table user_badges enable row level security;

revoke insert, update, delete on xp_events from authenticated, anon;
revoke insert, update, delete on user_badges from authenticated, anon;

create policy xp_events_read on xp_events for select using (
  (profile_id = auth.jwt()->>'sub' and can_access_platform()) or is_pn_dept()
);
create policy user_badges_read on user_badges for select using (
  (profile_id = auth.jwt()->>'sub' and can_access_platform()) or is_pn_dept()
);

create function award_gamification_xp(
  p_profile_id text,
  p_kind text,
  p_source_id uuid
) returns int
language plpgsql security definer set search_path = public as $$
declare
  p_xp int;
  p_daily_cap int;
  p_used int;
begin
  p_xp := case p_kind
    when 'goal_progress' then 10
    when 'material' then 5
    when 'photo' then 5
    else 0
  end;
  p_daily_cap := case p_kind
    when 'goal_progress' then 30
    when 'material' then 20
    when 'photo' then 15
    else 0
  end;

  if p_profile_id is null or p_xp = 0 or p_daily_cap = 0 then
    return 0;
  end if;

  select coalesce(sum(xp), 0) into p_used
  from xp_events
  where profile_id = p_profile_id
    and kind = p_kind
    and created_at >= date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest'
    and created_at < (date_trunc('day', now() at time zone 'Europe/Bucharest') + interval '1 day') at time zone 'Europe/Bucharest';

  if p_used + p_xp > p_daily_cap then
    return 0;
  end if;

  insert into xp_events(profile_id, kind, xp, source_id)
  values (p_profile_id, p_kind, p_xp, p_source_id);
  return p_xp;
end $$;

-- Add XP inside the existing activity trigger, preserving the event as the current signed-in user.
create or replace function log_platform_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  actor text := auth.jwt()->>'sub';
  pid uuid;
  kind text;
  source_id uuid;
begin
  if actor is null then return new; end if;

  if tg_table_name = 'goals' then
    pid := new.project_id;
    kind := 'goal_progress';
    source_id := new.id;
  elsif tg_table_name = 'materials' then
    pid := new.project_id;
    kind := 'material';
    source_id := new.id;
  elsif tg_table_name = 'material_files' then
    select project_id into pid from materials where id = new.material_id;
    kind := 'material';
    source_id := new.id;
  elsif tg_table_name = 'project_photos' then
    pid := new.project_id;
    kind := 'photo';
    source_id := new.id;
  else
    return new;
  end if;

  insert into activity_events(profile_id, kind, project_id)
  values (actor, kind, pid);
  perform award_gamification_xp(actor, kind, source_id);
  return new;
end $$;

revoke all on function award_gamification_xp(text, text, uuid) from public, authenticated, anon;
