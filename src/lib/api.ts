import { supabase } from './supabase';
import type { Task, Project, Profile, Section } from './types';
import { cairoToday, dayDiff } from './dates';

// ---- derived task values (computed at read, never stored — per the brief) ----

export function projectedFinish(t: Task): string | null {
  return t.actual_due ?? t.planned_due;
}

export function isLate(t: Task): boolean {
  return t.status !== 'Done' && !!t.planned_due && dayDiff(t.planned_due, cairoToday()) < 0;
}

export function delayDays(t: Task): number {
  if (!t.actual_due || !t.planned_due) return 0;
  return Math.max(dayDiff(t.actual_due, t.planned_due), 0);
}

export function overdueDays(t: Task): number {
  if (!isLate(t) || !t.planned_due) return 0;
  return dayDiff(cairoToday(), t.planned_due);
}

export function projectProgress(tasks: Task[]): { done: number; total: number; pct: number } {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'Done').length;
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
}

export function projectHealth(tasks: Task[]): 'Overdue' | 'On track' | 'No tasks' {
  if (tasks.length === 0) return 'No tasks';
  return tasks.some(isLate) ? 'Overdue' : 'On track';
}

export function nearestDue(tasks: Task[]): string | null {
  const dues = tasks.filter((t) => t.status !== 'Done' && t.planned_due).map((t) => t.planned_due!) ;
  dues.sort();
  return dues[0] ?? null;
}

// ---- data access ----

export async function getMyProfile(): Promise<Profile | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('profiles').select('*, job_titles(id,name)').eq('id', user.id).maybeSingle();
  return (data as Profile) ?? null;
}

export async function listProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*, job_titles(id,name)').is('deleted_at', null).order('created_at');
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function listJobTitles() {
  const { data } = await supabase.from('job_titles').select('*').order('name');
  return data ?? [];
}

export async function listResponsibilities() {
  const { data } = await supabase.from('responsibilities').select('*').order('name');
  return data ?? [];
}

export async function listProjects(type?: 'work' | 'month'): Promise<Project[]> {
  let q = supabase.from('projects')
    .select('*, year_plan:year_plans(year), section:sections(id,name,stages:section_stages(id,section_id,name,position,deleted_at))')
    .is('deleted_at', null).order('created_at', { ascending: false });
  if (type) q = q.eq('type', type);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as Project[]).map((p) => (p.section
    ? { ...p, section: { ...p.section, stages: (p.section.stages ?? []).filter((x) => !(x as unknown as { deleted_at?: string | null }).deleted_at).sort((a, b) => a.position - b.position) } }
    : p));
}

// Sections are data now: the manager adds, renames and removes them, and each
// one carries its own ordered stages. Seeded with Songs, Stories, YouTube.
type RawStage = { id: string; section_id: string; name: string; position: number; deleted_at?: string | null };
type RawSection = { id: string; name: string; position: number; stages?: RawStage[] | null };

export async function listSections(): Promise<Section[]> {
  const { data, error } = await supabase.from('sections')
    .select('*, stages:section_stages(id,section_id,name,position,deleted_at)')
    .is('deleted_at', null).order('position');
  if (error) throw error;
  return ((data ?? []) as unknown as RawSection[]).map((s) => ({
    id: s.id, name: s.name, position: s.position,
    stages: (s.stages ?? []).filter((x) => !x.deleted_at).sort((a, b) => a.position - b.position)
      .map((x) => ({ id: x.id, section_id: x.section_id, name: x.name, position: x.position })),
  }));
}

export async function listTasks(): Promise<Task[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select('*, assignee:profiles!tasks_assignee_id_fkey(id,name,email,status,role,job_title_id,responsibilities,settings,created_at,last_sign_in_at), work_project:projects!tasks_work_project_id_fkey(*, section:sections(id,name)), month_project:projects!tasks_month_project_id_fkey(*, year_plan:year_plans(year))')
    .is('deleted_at', null)
    .order('planned_due', { nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as Task[];
}

export async function getCompanySettings(): Promise<{ week_start: number }> {
  const { data } = await supabase.from('company_settings').select('week_start').eq('id', 1).maybeSingle();
  return { week_start: data?.week_start ?? 6 };
}

export function driveLinks(text: string | null): string[] {
  if (!text) return [];
  return text.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s));
}

export function errMsg(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
