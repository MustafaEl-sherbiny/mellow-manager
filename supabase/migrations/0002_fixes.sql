-- 0002 QA fixes
-- 1) notifications.task_id FK was violated because the INSERT-time notification ran in a
--    BEFORE INSERT trigger (task row did not exist yet). Move INSERT-time notifications
--    to a new AFTER INSERT trigger; keep date stamps and UPDATE-time notifications BEFORE.

create or replace function public.on_task_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- entering In progress stamps the actual start (also when created directly In progress)
  if new.status = 'In progress' and new.actual_start is null
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.actual_start := public.cairo_today();
  end if;

  -- entering Done stamps the actual delivery date (also when created directly Done)
  if new.status = 'Done' and new.actual_due is null
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.actual_due := public.cairo_today();
  end if;

  if tg_op = 'UPDATE' then
    -- done transition notifies the manager
    if old.status is distinct from new.status and new.status = 'Done' then
      insert into notifications (recipient_id, type, task_id, payload)
      select p.id, 'task_done', new.id, jsonb_build_object('title', new.title)
      from profiles p where p.role = 'admin' and p.status = 'active' and p.deleted_at is null;
    end if;

    -- reassignment notifies the new assignee
    if old.assignee_id is distinct from new.assignee_id and new.assignee_id is not null then
      insert into notifications (recipient_id, type, task_id, payload)
      values (new.assignee_id, 'task_assigned', new.id, jsonb_build_object('title', new.title));
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

create or replace function public.on_task_insert_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null then
    insert into notifications (recipient_id, type, task_id, payload)
    values (new.assignee_id, 'task_assigned', new.id, jsonb_build_object('title', new.title));
  end if;
  -- created directly as Done: notify the manager too
  if new.status = 'Done' then
    insert into notifications (recipient_id, type, task_id, payload)
    select p.id, 'task_done', new.id, jsonb_build_object('title', new.title)
    from profiles p where p.role = 'admin' and p.status = 'active' and p.deleted_at is null;
  end if;
  return new;
end $$;

drop trigger if exists trg_tasks_insert_notify on tasks;
create trigger trg_tasks_insert_notify after insert on tasks
  for each row execute function public.on_task_insert_notify();

-- 2) a Completed project reopens when a task is added or a task leaves Done
create or replace function public.maybe_complete_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.work_project_id is not null and new.status = 'Done' then
    update projects pr set status = 'Completed'
    where pr.id = new.work_project_id and pr.status not in ('Completed','Cancelled') and pr.deleted_at is null
      and exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null)
      and not exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null and t.status <> 'Done');
  end if;
  if new.work_project_id is not null and new.status <> 'Done' then
    update projects pr set status = 'In progress'
    where pr.id = new.work_project_id and pr.status = 'Completed' and pr.deleted_at is null;
  end if;
  return null;
end $$;

-- 3) realtime for the notification badge and list
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
