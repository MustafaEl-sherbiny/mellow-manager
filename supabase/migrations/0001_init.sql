-- Mellow production management, Phase 1 - Final (brief of Dec 4 2026)
-- Migration 0001: schema, seeds, triggers, RLS.

create extension if not exists citext;

-- ============ Tables ============

create table if not exists job_titles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists responsibilities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email citext not null unique,
  name text not null default '',
  job_title_id uuid references job_titles(id),
  responsibilities text[] not null default '{}',
  role text not null default 'member' check (role in ('admin','member')),
  status text not null default 'pending' check (status in ('pending','active','suspended','cancelled','rejected')),
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz,
  deleted_at timestamptz
);

create table if not exists year_plans (
  id uuid primary key default gen_random_uuid(),
  year int not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('work','month')),
  name text not null,
  content_type text check (content_type in ('Song','Story','YouTube')),
  goal text,
  status text not null default 'Planned' check (status in ('Proposed','Planned','In progress','Completed','Cancelled')),
  start_date date,
  end_date date,
  year_plan_id uuid references year_plans(id),
  month int check (month between 1 and 12),
  supervisor_id uuid references profiles(id),
  drive_links text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint month_project_needs_plan check (type='work' or (year_plan_id is not null and month is not null)),
  constraint work_project_has_content_type check (type='month' or content_type is not null),
  unique (year_plan_id, month)
);

create table if not exists project_months (
  project_id uuid not null references projects(id) on delete cascade,
  month_project_id uuid not null references projects(id) on delete cascade,
  primary key (project_id, month_project_id)
);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  work_project_id uuid references projects(id),
  month_project_id uuid not null references projects(id),
  assignee_id uuid references profiles(id),
  stage text,
  planned_start date,
  planned_due date,
  actual_start date,
  actual_due date,
  notes text,
  status text not null default 'Idea' check (status in ('Idea','Ready','In progress','Done')),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks(id),
  project_id uuid references projects(id),
  author_id uuid not null references profiles(id),
  body text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint comment_one_parent check (num_nonnulls(task_id, project_id) = 1)
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id),
  type text not null,
  task_id uuid references tasks(id),
  project_id uuid references projects(id),
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists activities (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles(id),
  entity_type text not null,
  entity_id uuid not null,
  change_type text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create table if not exists company_settings (
  id int primary key default 1 check (id = 1),
  week_start int not null default 6 check (week_start between 0 and 6), -- 6 = Saturday (brief recommendation)
  updated_at timestamptz not null default now()
);

create table if not exists email_outbox (
  id bigint generated always as identity primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  kind text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- Indexes required by the brief
create index if not exists idx_profiles_status on profiles(status);
create index if not exists idx_tasks_month_project on tasks(month_project_id);
create index if not exists idx_tasks_planned_due on tasks(planned_due);
create index if not exists idx_tasks_assignee on tasks(assignee_id);
create index if not exists idx_tasks_work_project on tasks(work_project_id);
create index if not exists idx_projects_type_status on projects(type, status);
create index if not exists idx_notifications_recipient on notifications(recipient_id, read_at);

-- ============ Helpers ============

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and status = 'active' and deleted_at is null) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and status = 'active' and deleted_at is null) $$;

create or replace function public.is_board_member() returns boolean
language sql stable security definer set search_path = public as
$$ select exists(select 1 from profiles p join job_titles j on j.id = p.job_title_id
   where p.id = auth.uid() and p.status = 'active' and p.deleted_at is null and j.name = 'Board member' and j.deleted_at is null) $$;

create or replace function public.cairo_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- ============ Auth signup -> pending profile + notify admins ============

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, job_title_id, responsibilities)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', ''),
    nullif(new.raw_user_meta_data->>'job_title_id', '')::uuid,
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'responsibilities','[]'::jsonb)) x), '{}')
  );
  insert into public.notifications (recipient_id, type, payload)
  select p.id, 'new_account_request', jsonb_build_object('name', coalesce(new.raw_user_meta_data->>'name',''), 'email', new.email, 'user_id', new.id)
  from public.profiles p where p.role = 'admin' and p.status = 'active' and p.deleted_at is null;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- A rejected account may request approval again with the same email
create or replace function public.request_account_again() returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set status = 'pending'
  where id = auth.uid() and status = 'rejected';
  insert into notifications (recipient_id, type, payload)
  select p.id, 'new_account_request', jsonb_build_object('name', pr.name, 'email', pr.email, 'user_id', pr.id, 'again', true)
  from profiles p, profiles pr
  where pr.id = auth.uid() and p.role = 'admin' and p.status = 'active' and p.deleted_at is null;
end $$;

create or replace function public.touch_signin() returns void
language sql security definer set search_path = public as
$$ update profiles set last_sign_in_at = now() where id = auth.uid() $$;

-- Manager reopen of a done task, with mandatory comment
create or replace function public.reopen_task(p_task_id uuid, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks%rowtype;
begin
  if not public.is_admin() then raise exception 'Only the manager can reopen tasks'; end if;
  if p_comment is null or btrim(p_comment) = '' then raise exception 'A comment is required to reopen'; end if;
  select * into t from tasks where id = p_task_id and deleted_at is null;
  if not found then raise exception 'Task not found'; end if;
  if t.status <> 'Done' then raise exception 'Task is not done'; end if;
  insert into comments (task_id, author_id, body) values (p_task_id, auth.uid(), p_comment);
  update tasks set status = 'In progress', actual_due = null where id = p_task_id;
  if t.assignee_id is not null then
    insert into notifications (recipient_id, type, task_id, payload)
    values (t.assignee_id, 'task_reopened', p_task_id, jsonb_build_object('comment', p_comment, 'title', t.title));
  end if;
end $$;

-- ============ Triggers ============

-- Activity log for projects and tasks (every change, with actor and time)
create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text;
begin
  if tg_op = 'INSERT' then
    v_type := 'create';
    insert into activities (actor_id, entity_type, entity_id, change_type, before, after)
    values (auth.uid(), tg_table_name, new.id, v_type, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    v_type := case when old.deleted_at is null and new.deleted_at is not null then 'delete' else 'update' end;
    if to_jsonb(old) is distinct from to_jsonb(new) then
      insert into activities (actor_id, entity_type, entity_id, change_type, before, after)
      values (auth.uid(), tg_table_name, new.id, v_type, to_jsonb(old), to_jsonb(new));
    end if;
    return new;
  end if;
  return null;
end $$;

drop trigger if exists trg_projects_activity on projects;
create trigger trg_projects_activity after insert or update on projects
  for each row execute function public.log_activity();
drop trigger if exists trg_tasks_activity on tasks;
create trigger trg_tasks_activity after insert or update on tasks
  for each row execute function public.log_activity();

-- Task lifecycle: dates, notifications, auto-close of the work project
create or replace function public.on_task_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.assignee_id is not null then
      insert into notifications (recipient_id, type, task_id, payload)
      values (new.assignee_id, 'task_assigned', new.id, jsonb_build_object('title', new.title));
    end if;
    return new;
  end if;

  -- entering In progress stamps the actual start
  if old.status is distinct from new.status and new.status = 'In progress' and new.actual_start is null then
    new.actual_start := public.cairo_today();
  end if;

  -- done stamps the actual delivery date (Cairo) and notifies the manager
  if old.status is distinct from new.status and new.status = 'Done' then
    if new.actual_due is null then new.actual_due := public.cairo_today(); end if;
    insert into notifications (recipient_id, type, task_id, payload)
    select p.id, 'task_done', new.id, jsonb_build_object('title', new.title)
    from profiles p where p.role = 'admin' and p.status = 'active' and p.deleted_at is null;
  end if;

  -- reassignment notifies the new assignee
  if old.assignee_id is distinct from new.assignee_id and new.assignee_id is not null then
    insert into notifications (recipient_id, type, task_id, payload)
    values (new.assignee_id, 'task_assigned', new.id, jsonb_build_object('title', new.title));
  end if;

  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_tasks_lifecycle on tasks;
create trigger trg_tasks_lifecycle before insert or update on tasks
  for each row execute function public.on_task_change();

-- Auto-close the work project when all its tasks are done (after update)
create or replace function public.maybe_complete_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.work_project_id is not null and new.status = 'Done' then
    update projects pr set status = 'Completed'
    where pr.id = new.work_project_id and pr.status not in ('Completed','Cancelled') and pr.deleted_at is null
      and exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null)
      and not exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null and t.status <> 'Done');
  end if;
  return null;
end $$;

drop trigger if exists trg_tasks_autocomplete on tasks;
create trigger trg_tasks_autocomplete after insert or update of status on tasks
  for each row execute function public.maybe_complete_project();

-- Members may only mark their own tasks done; everything else is manager-only
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if old.assignee_id is distinct from auth.uid() then
    raise exception 'You can only update your own tasks';
  end if;
  if new.status = 'Done' and old.status <> 'Done'
     and new.title is not distinct from old.title
     and new.work_project_id is not distinct from old.work_project_id
     and new.month_project_id is not distinct from old.month_project_id
     and new.assignee_id is not distinct from old.assignee_id
     and new.stage is not distinct from old.stage
     and new.planned_start is not distinct from old.planned_start
     and new.planned_due is not distinct from old.planned_due
     and new.priority is not distinct from old.priority
     and new.description is not distinct from old.description
     and new.deleted_at is not distinct from old.deleted_at then
    return new;
  end if;
  raise exception 'Only the manager can edit tasks';
end $$;

drop trigger if exists trg_tasks_guard on tasks;
create trigger trg_tasks_guard before update on tasks
  for each row execute function public.guard_task_update();

-- Cannot assign a task to a suspended / cancelled / rejected / pending account
create or replace function public.guard_task_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if new.assignee_id is null then return new; end if;
  select status into st from profiles where id = new.assignee_id;
  if st is distinct from 'active' then
    raise exception 'Cannot assign a task to an account that is not active';
  end if;
  return new;
end $$;

drop trigger if exists trg_tasks_assignee on tasks;
create trigger trg_tasks_assignee before insert or update of assignee_id on tasks
  for each row execute function public.guard_task_assignee();

-- Profile guard: non-managers can only change their own name and settings
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if old.id <> auth.uid() then raise exception 'Not allowed'; end if;
  if new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.email is distinct from old.email
     or new.job_title_id is distinct from old.job_title_id
     or new.responsibilities is distinct from old.responsibilities
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'Only the manager can change these fields';
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_guard on profiles;
create trigger trg_profiles_guard before update on profiles
  for each row execute function public.guard_profile_update();

-- Notify on account approval / rejection
create or replace function public.notify_account_result() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status is distinct from new.status and new.status in ('active','rejected') and old.status = 'pending' then
    insert into notifications (recipient_id, type, payload)
    values (new.id, 'account_result', jsonb_build_object('result', new.status));
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_result on profiles;
create trigger trg_profiles_result after update of status on profiles
  for each row execute function public.notify_account_result();

-- Year plans: only the next year, in order, never a past year
create or replace function public.guard_year_plan() returns trigger
language plpgsql security definer set search_path = public as $$
declare mx int;
begin
  select max(year) into mx from year_plans where deleted_at is null;
  if mx is null then
    if new.year < extract(year from now())::int then
      raise exception 'Cannot add a past year';
    end if;
  elsif new.year <> mx + 1 then
    raise exception 'Only the next year in order can be added';
  end if;
  new.name := coalesce(nullif(new.name,''), new.year || ' Plan');
  return new;
end $$;

drop trigger if exists trg_year_plans_guard on year_plans;
create trigger trg_year_plans_guard before insert on year_plans
  for each row execute function public.guard_year_plan();

-- Auto-create the 12 month projects of a new year plan
create or replace function public.create_year_months() returns trigger
language plpgsql security definer set search_path = public as $$
declare m int; mnames text[] := array['January','February','March','April','May','June','July','August','September','October','November','December'];
begin
  for m in 1..12 loop
    insert into projects (type, name, status, year_plan_id, month)
    values ('month', mnames[m] || ' ' || new.year, 'Planned', new.id, m);
  end loop;
  return new;
end $$;

drop trigger if exists trg_year_plans_months on year_plans;
create trigger trg_year_plans_months after insert on year_plans
  for each row execute function public.create_year_months();

-- Work project links only months within a single year (Phase 1 deferred decision)
create or replace function public.guard_project_month_link() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int; other int;
begin
  select yp.year into y from projects p join year_plans yp on yp.id = p.year_plan_id where p.id = new.month_project_id;
  select yp.year into other from projects p
    join project_months pm on pm.month_project_id = p.id
    join year_plans yp on yp.id = p.year_plan_id
   where pm.project_id = new.project_id and yp.year <> y limit 1;
  if other is not null then
    raise exception 'Phase 1: a work project links months within a single year only';
  end if;
  return new;
end $$;

drop trigger if exists trg_pm_guard on project_months;
create trigger trg_pm_guard before insert on project_months
  for each row execute function public.guard_project_month_link();

-- A job title in use cannot be deleted (soft delete guard)
create or replace function public.guard_title_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.deleted_at is null and new.deleted_at is not null
     and exists(select 1 from profiles where job_title_id = old.id and deleted_at is null) then
    raise exception 'This job title is used by at least one account and cannot be deleted';
  end if;
  return new;
end $$;

drop trigger if exists trg_titles_guard on job_titles;
create trigger trg_titles_guard before update on job_titles
  for each row execute function public.guard_title_delete();

-- ============ RLS ============

alter table job_titles enable row level security;
alter table responsibilities enable row level security;
alter table profiles enable row level security;
alter table year_plans enable row level security;
alter table projects enable row level security;
alter table project_months enable row level security;
alter table tasks enable row level security;
alter table comments enable row level security;
alter table notifications enable row level security;
alter table activities enable row level security;
alter table company_settings enable row level security;
alter table email_outbox enable row level security;

-- Job titles & responsibilities: readable by anyone (signup dropdown), managed by the manager
create policy titles_read on job_titles for select using (deleted_at is null);
create policy titles_write on job_titles for insert with check (public.is_admin());
create policy titles_update on job_titles for update using (public.is_admin()) with check (public.is_admin());
create policy resp_read on responsibilities for select using (deleted_at is null);
create policy resp_write on responsibilities for insert with check (public.is_admin());
create policy resp_update on responsibilities for update using (public.is_admin()) with check (public.is_admin());

-- Profiles: everyone active sees all (Team screen); a user sees their own row while pending
create policy profiles_read on profiles for select
  using (public.is_active_user() or id = auth.uid());
create policy profiles_update on profiles for update
  using (public.is_admin() or id = auth.uid())
  with check (public.is_admin() or id = auth.uid());

-- Projects: all active users read; the manager writes; board members may propose work projects
create policy projects_read on projects for select using (public.is_active_user());
create policy projects_insert on projects for insert
  with check (public.is_admin() or (public.is_board_member() and type = 'work' and status = 'Proposed'));
create policy projects_update on projects for update
  using (public.is_admin()) with check (public.is_admin());

create policy pm_read on project_months for select using (public.is_active_user());
create policy pm_write on project_months for insert with check (public.is_admin());
create policy pm_update on project_months for update using (public.is_admin()) with check (public.is_admin());
create policy pm_delete on project_months for delete using (public.is_admin());

-- Tasks: all active users read; manager writes; a member creates a task for themselves
create policy tasks_read on tasks for select using (public.is_active_user());
create policy tasks_insert on tasks for insert
  with check (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()));
create policy tasks_update on tasks for update
  using (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()))
  with check (public.is_admin() or (public.is_active_user() and assignee_id = auth.uid()));

-- Comments: all active users read; any active user writes as themselves
create policy comments_read on comments for select using (public.is_active_user());
create policy comments_insert on comments for insert
  with check (public.is_active_user() and author_id = auth.uid());
create policy comments_update on comments for update
  using (public.is_admin()) with check (public.is_admin());

-- Notifications: own only
create policy notifications_read on notifications for select using (recipient_id = auth.uid());
create policy notifications_update on notifications for update
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- Activities: read for active users, written by triggers only
create policy activities_read on activities for select using (public.is_active_user());

-- Year plans: read for active users, manager writes
create policy year_plans_read on year_plans for select using (public.is_active_user());
create policy year_plans_write on year_plans for insert with check (public.is_admin());
create policy year_plans_update on year_plans for update using (public.is_admin()) with check (public.is_admin());

-- Company settings: read for active users, manager writes
create policy settings_read on company_settings for select using (public.is_active_user());
create policy settings_update on company_settings for update using (public.is_admin()) with check (public.is_admin());

-- Email outbox: manager reads (send log incl. failures); written by the backend
create policy outbox_read on email_outbox for select using (public.is_admin());

-- ============ Seeds ============

insert into job_titles (name) values
  ('Board member'), ('Illustrator'), ('Animator'), ('Script writer'),
  ('Social media'), ('Voice over'), ('Audio producer')
on conflict (name) do nothing;

insert into responsibilities (name) values
  ('Marketing'), ('Business development'), ('Social media'), ('Finance'), ('Legal')
on conflict (name) do nothing;

insert into company_settings (id, week_start) values (1, 6) on conflict (id) do nothing;

insert into year_plans (year, name) values (2026, '2026 Plan') on conflict (year) do nothing;
