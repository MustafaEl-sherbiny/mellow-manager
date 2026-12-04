-- Auto-close a work project also when the last open task is soft-deleted,
-- and keep the reopen behavior. Fires on any task insert/update now.
create or replace function public.maybe_complete_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.work_project_id is null then return null; end if;

  -- a live task that is not Done reopens a Completed project
  if new.deleted_at is null and new.status <> 'Done' then
    update projects pr set status = 'In progress'
    where pr.id = new.work_project_id and pr.status = 'Completed' and pr.deleted_at is null;
  end if;

  -- all remaining live tasks Done (or none left open) closes the project
  update projects pr set status = 'Completed'
  where pr.id = new.work_project_id and pr.status not in ('Completed','Cancelled') and pr.deleted_at is null
    and exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null)
    and not exists(select 1 from tasks t where t.work_project_id = pr.id and t.deleted_at is null and t.status <> 'Done');
  return null;
end $$;

drop trigger if exists trg_tasks_autocomplete on tasks;
create trigger trg_tasks_autocomplete after insert or update on tasks
  for each row execute function public.maybe_complete_project();
