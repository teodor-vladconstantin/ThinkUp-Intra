-- 1. Monthly objectives per department (template: Obiective.pdf).
-- plan (department + month) -> groups (subdepartment / category) -> objectives (+ min. 3 extensions) -> steps (a. / i.)
-- Read: the CD and the department's own members. Write: superadmin, CEO, President, VP of that department.
create function can_write_dept_plan(p_dept int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    is_superadmin() or my_role() in ('ceo','president') or (my_role() = 'vp' and my_dept() = p_dept), false)
$$;

create function can_read_dept(p_dept int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_cd() or my_dept() = p_dept, false)
$$;

create table objective_plans (
  id            uuid primary key default gen_random_uuid(),
  department_id int  not null references departments(id),
  period        date not null check (period = date_trunc('month', period)::date),
  due_date      date,
  reviewed      text check (length(reviewed) <= 100),  -- "Revizuit la: 2 / 3 / 4 / 5 (luna)"
  created_by    text not null references profiles(clerk_id),
  created_at    timestamptz not null default now(),
  unique (department_id, period)
);

create table objective_groups (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references objective_plans(id) on delete cascade,
  name           text not null check (length(name) between 1 and 200),
  responsible_id text references profiles(clerk_id),
  position       int not null default 0
);

create table objectives (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references objective_groups(id) on delete cascade,
  kind           text not null default 'objective' check (kind in ('objective','extension')),
  extension_type text check (extension_type in ('improvement','new')),
  title          text not null check (length(title) between 1 and 300),
  deadline       date,
  est_hours      numeric(6,1) check (est_hours >= 0),
  responsible_id text references profiles(clerk_id),
  done           boolean not null default false,
  position       int not null default 0,
  check (kind = 'extension' or extension_type is null)
);

create table objective_steps (
  id             uuid primary key default gen_random_uuid(),
  objective_id   uuid not null references objectives(id) on delete cascade,
  parent_id      uuid references objective_steps(id) on delete cascade,  -- Pas 1.1 under Pas 1
  title          text not null check (length(title) between 1 and 300),
  est_hours      numeric(6,1) check (est_hours >= 0),
  deadline       date,
  responsible_id text references profiles(clerk_id),
  done           boolean not null default false,
  position       int not null default 0
);
create index on objective_groups (plan_id);
create index on objectives (group_id);
create index on objective_steps (objective_id);

alter table objective_plans  enable row level security;
alter table objective_groups enable row level security;
alter table objectives       enable row level security;
alter table objective_steps  enable row level security;

create policy op_read  on objective_plans for select using (can_read_dept(department_id));
create policy op_write on objective_plans for all
  using (can_write_dept_plan(department_id))
  with check (can_write_dept_plan(department_id) and created_by = auth.jwt()->>'sub');

-- Children inherit visibility from the plan (the exists() runs under the plan's own RLS).
create policy og_read  on objective_groups for select using (exists (select 1 from objective_plans p where p.id = plan_id));
create policy og_write on objective_groups for all
  using      (exists (select 1 from objective_plans p where p.id = plan_id and can_write_dept_plan(p.department_id)))
  with check (exists (select 1 from objective_plans p where p.id = plan_id and can_write_dept_plan(p.department_id)));

create policy ob_read  on objectives for select using (exists (select 1 from objective_groups g where g.id = group_id));
create policy ob_write on objectives for all
  using      (exists (select 1 from objective_groups g join objective_plans p on p.id = g.plan_id where g.id = group_id and can_write_dept_plan(p.department_id)))
  with check (exists (select 1 from objective_groups g join objective_plans p on p.id = g.plan_id where g.id = group_id and can_write_dept_plan(p.department_id)));

create policy os_read  on objective_steps for select using (exists (select 1 from objectives o where o.id = objective_id));
create policy os_write on objective_steps for all
  using      (exists (select 1 from objectives o join objective_groups g on g.id = o.group_id join objective_plans p on p.id = g.plan_id where o.id = objective_id and can_write_dept_plan(p.department_id)))
  with check (exists (select 1 from objectives o join objective_groups g on g.id = o.group_id join objective_plans p on p.id = g.plan_id where o.id = objective_id and can_write_dept_plan(p.department_id)));

-- 2. Monthly department report (template: Raport PN octombrie.pdf).
-- One report per department per month. The VP writes the general part and the unforeseen events;
-- every member (mentor or VP) writes their own activity entries, each linked to an objective.
create table dept_reports (
  id            uuid primary key default gen_random_uuid(),
  department_id int  not null references departments(id),
  period        date not null check (period = date_trunc('month', period)::date),
  numbers       text check (length(numbers) <= 5000),  -- updated numbers: followers / partners / money
  general       text check (length(general) <= 8000),  -- general activity
  created_by    text not null references profiles(clerk_id),
  updated_at    timestamptz not null default now(),
  unique (department_id, period)
);

create table report_entries (
  id                  uuid primary key default gen_random_uuid(),
  report_id           uuid not null references dept_reports(id) on delete cascade,
  member_id           text not null references profiles(clerk_id),
  section             text not null check (section in ('A','B','C')),  -- A feedback/verification, B department, C other departments
  other_department_id int references departments(id),                  -- for section C
  entry_date          date not null,
  description         text not null check (length(description) between 1 and 1000),
  minutes             int check (minutes between 0 and 6000),
  objective_id        uuid references objectives(id) on delete set null,
  meeting_id          uuid references meetings(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index on report_entries (report_id, member_id);
create index on report_entries (objective_id);
create index on report_entries (meeting_id);

create table report_events (  -- unforeseen events
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references dept_reports(id) on delete cascade,
  title       text not null check (length(title) between 1 and 200),
  description text check (length(description) <= 3000),
  event_date  date,
  hours       numeric(5,1) check (hours >= 0),
  created_by  text not null references profiles(clerk_id),
  created_at  timestamptz not null default now()
);
create index on report_events (report_id);

alter table dept_reports   enable row level security;
alter table report_entries enable row level security;
alter table report_events  enable row level security;

-- Members edit their own entries in the current and the previous month; the VP of the department,
-- CEO, President and superadmin edit everything, any month.
create function can_edit_report(p_report uuid, p_member text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(exists (
    select 1 from dept_reports r where r.id = p_report and (
      can_write_dept_plan(r.department_id)
      or (p_member = auth.jwt()->>'sub' and my_role() = 'mentor' and my_dept() = r.department_id
          and r.period >= (report_period() - interval '1 month')::date))), false)
$$;

create policy dr_read   on dept_reports for select using (can_read_dept(department_id));
-- A mentor may open the (empty) report of the month so they can add entries; the general part stays with the VP.
create policy dr_insert on dept_reports for insert with check (
  created_by = auth.jwt()->>'sub'
  and (can_write_dept_plan(department_id)
       or (my_role() = 'mentor' and my_dept() = department_id and period >= (report_period() - interval '1 month')::date)));
create policy dr_update on dept_reports for update using (can_write_dept_plan(department_id)) with check (can_write_dept_plan(department_id));
create policy dr_delete on dept_reports for delete using (is_superadmin());

create policy re_read   on report_entries for select using (exists (select 1 from dept_reports r where r.id = report_id));
create policy re_insert on report_entries for insert with check (can_edit_report(report_id, member_id));
create policy re_update on report_entries for update using (can_edit_report(report_id, member_id)) with check (can_edit_report(report_id, member_id));
create policy re_delete on report_entries for delete using (can_edit_report(report_id, member_id));

create policy rev_read  on report_events for select using (exists (select 1 from dept_reports r where r.id = report_id));
create policy rev_write on report_events for all
  using      (exists (select 1 from dept_reports r where r.id = report_id and can_write_dept_plan(r.department_id)))
  with check (exists (select 1 from dept_reports r where r.id = report_id and can_write_dept_plan(r.department_id))
              and created_by = auth.jwt()->>'sub');

-- 3. Superadmin edits everything: the missing update / delete rules.
create function can_write_meeting_row(p_meeting uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_superadmin() or exists (
    select 1 from meetings m where m.id = p_meeting and (
      (m.kind = 'cd' and my_role() = 'secretary')
      or (m.kind = 'department' and my_role() = 'vp' and m.department_id = my_dept()))), false)
$$;

create policy decisions_update on decisions for update using (can_write_meeting_row(meeting_id)) with check (can_write_meeting_row(meeting_id));
create policy decisions_delete on decisions for delete using (can_write_meeting_row(meeting_id));

-- Deleting a meeting keeps its tasks (link cleared) and removes its decisions.
alter table tasks     drop constraint if exists tasks_meeting_id_fkey;
alter table tasks     add constraint tasks_meeting_id_fkey foreign key (meeting_id) references meetings(id) on delete set null;
alter table decisions drop constraint if exists decisions_meeting_id_fkey;
alter table decisions add constraint decisions_meeting_id_fkey foreign key (meeting_id) references meetings(id) on delete cascade;
create policy meetings_delete on meetings for delete using (is_superadmin());

create policy tasks_delete on tasks for delete using (is_superadmin());
create policy ann_delete   on announcements for delete using (is_superadmin());
create policy docs_delete  on documents for delete using (is_superadmin());

-- 4. Everything that moves lands in activity_log (superadmin reads it all: policy log_read).
create trigger log_objective_plans  after insert or update or delete on objective_plans  for each row execute function log_activity();
create trigger log_objectives       after insert or update or delete on objectives       for each row execute function log_activity();
create trigger log_dept_reports     after insert or update or delete on dept_reports     for each row execute function log_activity();
create trigger log_report_entries   after insert or update or delete on report_entries   for each row execute function log_activity();
create trigger log_report_events    after insert or update or delete on report_events    for each row execute function log_activity();
create trigger log_announcements    after insert or update or delete on announcements    for each row execute function log_activity();
create trigger log_documents        after insert or update or delete on documents        for each row execute function log_activity();
