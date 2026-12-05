import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listProjects, listTasks, listProfiles, isLate, errMsg } from '../lib/api';
import { cairoToday, fmtDateTime, dayDiff, weekStartDate } from '../lib/dates';
import { TaskRow, EmptyNote } from '../components/ui';
import type { Profile, Project, Task } from '../lib/types';
import { MONTH_NAMES } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

export default function Home({ profile }: { profile: Profile }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workProjects, setWorkProjects] = useState<Project[]>([]);
  const [monthProject, setMonthProject] = useState<Project | null>(null);
  const [pending, setPending] = useState<Profile[]>([]);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const today = cairoToday();
  const [cy, cm] = today.split('-').map(Number);

  async function load() {
    try {
      const [t, wp, mp] = await Promise.all([listTasks(), listProjects('work'), listProjects('month')]);
      setTasks(t); setWorkProjects(wp);
      setMonthProject(mp.find((p) => p.month === cm && p.year_plan?.year === cy) ?? null);
      if (profile.role === 'admin') {
        const all = await listProfiles();
        setPending(all.filter((x) => x.status === 'pending'));
      }
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const monthTasks = monthProject ? tasks.filter((t) => t.month_project_id === monthProject.id) : [];
  const monthProjectIds = new Set(monthTasks.map((t) => t.work_project_id).filter(Boolean));
  const done = monthTasks.filter((t) => t.status === 'Done');
  // Overdue counts every overdue task, the same set the Overdue page lists.
  const late = tasks.filter(isLate);
  // "Done this week" counts from this week's Saturday up to today.
  const weekStartIso = weekStartDate(today, 6);
  const doneThisWeek = tasks.filter((t) => t.status === 'Done' && t.actual_due && t.actual_due >= weekStartIso && t.actual_due <= today);
  const recentDone = tasks
    .filter((t) => t.status === 'Done' && t.actual_due && dayDiff(today, t.actual_due) <= 7)
    .sort((a, b) => (a.actual_due! < b.actual_due! ? 1 : -1))
    .slice(0, 10);

  async function approve(id: string) {
    await supabase.from('profiles').update({ status: 'active' }).eq('id', id);
    load();
  }
  async function reject(id: string) {
    await supabase.from('profiles').update({ status: 'rejected' }).eq('id', id);
    load();
  }

  return (
    <div>
      <h1>{MONTH_NAMES[cm - 1]} {cy}</h1>
      {error && <div className="error-box">{error}</div>}

      <div className="grid cols4 mb">
        <div className="card stat"><div className="num">{monthProjectIds.size}</div><div className="lbl">Projects this month</div></div>
        <div className="card stat"><div className="num" style={{ color: 'var(--status-done)' }}>{done.length}</div><div className="lbl">Tasks completed</div></div>
        <div className="card stat"><div className="num" style={{ color: 'var(--color-danger)' }}>{late.length}</div><div className="lbl">Overdue</div></div>
        <div className="card stat"><div className="num">{doneThisWeek.length}</div><div className="lbl">Done this week</div></div>
      </div>

      {profile.role === 'admin' && pending.length > 0 && (
        <div className="card mb">
          <h2 style={{ marginTop: 0 }}>Account requests ({pending.length})</h2>
          {pending.map((p) => (
            <div key={p.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{p.name || p.email}</div>
                <div className="small muted">{p.email} · {p.job_titles?.name ?? 'no title'} · {fmtDateTime(p.created_at)}</div>
                {p.responsibilities.length > 0 && <div className="small muted">Responsibilities: {p.responsibilities.join(', ')}</div>}
              </div>
              <button className="primary small" onClick={() => approve(p.id)}>Approve</button>
              <button className="danger small" onClick={() => reject(p.id)}>Reject</button>
            </div>
          ))}
        </div>
      )}

      <h2>Recently done</h2>
      {recentDone.length === 0 ? <EmptyNote>Nothing finished in the last 7 days.</EmptyNote> :
        recentDone.map((t) => (
          <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
        ))}

      <p className="small muted mt">Open <Link to="/week">Week</Link> for this week's work, or <Link to="/overdue">Overdue</Link> for everything overdue.</p>
      <span style={{ display: 'none' }}>{workProjects.length}</span>
    </div>
  );
}
