-- A rejected user must be able to set their own status back to pending (request_account_again).
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if old.id <> auth.uid() then raise exception 'Not allowed'; end if;
  if new.role is distinct from old.role
     or new.email is distinct from old.email
     or new.job_title_id is distinct from old.job_title_id
     or new.responsibilities is distinct from old.responsibilities
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'Only the manager can change these fields';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'rejected' and new.status = 'pending') then
    raise exception 'Only the manager can change these fields';
  end if;
  return new;
end $$;
