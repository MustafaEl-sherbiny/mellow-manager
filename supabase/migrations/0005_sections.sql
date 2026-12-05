-- Plan sections become data the manager controls: a list of sections, each with
-- its own ordered stages. Seeded with the three the brief fixed (Songs, Stories,
-- YouTube) so existing work keeps its place. A work project now picks a section
-- instead of the hard-coded content type.

create table if not exists sections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists section_stages (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references sections(id) on delete cascade,
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- seed the three sections the brief fixed, once
insert into sections (name, position)
select v.name, v.pos from (values ('Songs', 1), ('Stories', 2), ('YouTube', 3)) as v(name, pos)
where not exists (select 1 from sections);

insert into section_stages (section_id, name, position)
select s.id, v.name, v.pos
from sections s
join (values
  ('Songs', 'Audio (Initial)', 1), ('Songs', 'Audio (Final)', 2), ('Songs', 'Script Writing', 3),
  ('Songs', 'Illustration', 4), ('Songs', 'Animation', 5), ('Songs', 'Final Review', 6),
  ('Stories', 'Script Writing', 1), ('Stories', 'Voice Over', 2), ('Stories', 'Sound Effects', 3),
  ('Stories', 'Illustration', 4), ('Stories', 'Animation', 5), ('Stories', 'Final Review', 6),
  ('YouTube', 'YouTube Publishing', 1)
) as v(section, name, pos) on v.section = s.name
where not exists (select 1 from section_stages);

-- work projects point at a section
alter table projects add column if not exists section_id uuid references sections(id);

update projects p set section_id = s.id
from sections s
where p.section_id is null and p.type = 'work' and s.name = case p.content_type
  when 'Song' then 'Songs' when 'Story' then 'Stories' when 'YouTube' then 'YouTube' else null end;

alter table projects drop constraint if exists work_project_has_content_type;
alter table projects add constraint work_project_has_section check (type = 'month' or section_id is not null);

alter table sections enable row level security;
alter table section_stages enable row level security;

drop policy if exists sections_read on sections;
create policy sections_read on sections for select using (public.is_active_user());
drop policy if exists sections_write on sections;
create policy sections_write on sections for insert with check (public.is_admin());
drop policy if exists sections_update on sections;
create policy sections_update on sections for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists stages_read on section_stages;
create policy stages_read on section_stages for select using (public.is_active_user());
drop policy if exists stages_write on section_stages;
create policy stages_write on section_stages for insert with check (public.is_admin());
drop policy if exists stages_update on section_stages;
create policy stages_update on section_stages for update using (public.is_admin()) with check (public.is_admin());

-- a section in use cannot be removed, and neither can a stage that has rows
create or replace function public.guard_section_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and exists (select 1 from projects where section_id = old.id and deleted_at is null) then
    raise exception 'This section still has work projects. Move or delete them first.';
  end if;
  return new;
end $$;
drop trigger if exists trg_section_guard on sections;
create trigger trg_section_guard before update on sections
  for each row execute function public.guard_section_delete();

create or replace function public.guard_stage_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and exists (
       select 1 from tasks t join projects p on p.id = t.work_project_id
       where p.section_id = old.section_id and t.stage = old.name and t.deleted_at is null) then
    raise exception 'This stage still has plan rows. Remove them first.';
  end if;
  return new;
end $$;
drop trigger if exists trg_stage_guard on section_stages;
create trigger trg_stage_guard before update on section_stages
  for each row execute function public.guard_stage_delete();
