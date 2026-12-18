-- 1. Warnings: the president warns anyone on the platform, the VP PN only PN mentors (superadmin: anyone).
create function can_warn(p_target text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    p_target <> (auth.jwt()->>'sub')
    and has_platform_access(p_target)
    and (
      is_superadmin()
      or my_role() = 'president'
      or (
        my_role() = 'vp' and is_pn_dept()
        and exists (
          select 1 from profiles p left join departments d on d.id = p.department_id
          where p.clerk_id = p_target and (p.is_superadmin or d.name = 'PN'))
      )
    ), false)
$$;

drop policy warn_read on warnings;
drop policy warn_ins on warnings;
drop policy warn_upd on warnings;
create policy warn_read on warnings for select using (
  (student_id = auth.jwt()->>'sub' and can_access_platform()) or is_pn_dept() or my_role() = 'president');
create policy warn_ins on warnings for insert with check (
  issued_by = auth.jwt()->>'sub' and can_warn(student_id));
create policy warn_upd on warnings for update using (
  my_role() = 'president'
  or (is_pn_dept() and (issued_by = auth.jwt()->>'sub' or my_role() = 'vp' or is_superadmin())));

-- 2. Challenges can be deleted by their author. Projects keep living (challenge cleared);
-- a graded challenge cannot be deleted (submissions keep the default restrict): archive it instead.
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'projects'::regclass and confrelid = 'challenges'::regclass and contype = 'f';
  execute format('alter table projects drop constraint %I', c);
end $$;
alter table projects add constraint projects_challenge_id_fkey
  foreign key (challenge_id) references challenges(id) on delete set null;

create policy ch_delete on challenges for delete using (
  is_pn_dept() and (created_by = auth.jwt()->>'sub' or is_superadmin()));

-- 3. Reports: one per department per month, edited all month. The department's meetings of that
-- month are copied in on every save (a mentor may read them, the CD may not read other departments').
alter table report_responses
  add column department_id int references departments(id),
  add column period date,
  add column meetings jsonb not null default '[]',
  add column updated_at timestamptz not null default now(),
  add constraint rr_period_pair check ((department_id is null) = (period is null));
-- Older responses keep both null (nulls are distinct, so they never collide).
create unique index report_responses_dept_period on report_responses (form_id, department_id, period);

create function report_period() returns date
language sql stable as $$
  select date_trunc('month', timezone('Europe/Bucharest', now()))::date
$$;

drop policy rr_read on report_responses;
drop policy rr_insert on report_responses;
create policy rr_read on report_responses for select using (
  is_cd() or submitted_by = auth.jwt()->>'sub'
  or (my_role() = 'mentor' and department_id is not null and department_id = my_dept()));
create policy rr_insert on report_responses for insert with check (
  my_role() = 'mentor'
  and submitted_by = auth.jwt()->>'sub'
  and department_id = my_dept()
  and period = report_period()
  and exists (select 1 from report_forms f where f.id = form_id and f.is_open));
create policy rr_update on report_responses for update
  using (is_cd() or (my_role() = 'mentor' and department_id = my_dept() and period = report_period()))
  with check (is_cd() or (my_role() = 'mentor' and department_id = my_dept() and period = report_period()));
create policy rr_delete on report_responses for delete using (
  is_cd() or (my_role() = 'mentor' and department_id = my_dept() and period = report_period()));

-- Ownership columns never change from the client.
revoke update on report_responses from authenticated, anon;
grant update (answers, meetings, updated_at) on report_responses to authenticated;
