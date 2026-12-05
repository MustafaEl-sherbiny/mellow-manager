import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listTasks, getCompanySettings, errMsg } from '../lib/api';
import { cairoToday, weekDays, weekendDays, fmtDate } from '../lib/dates';
import { sortOverdueFirst, TaskRow, EmptyNote } from '../components/ui';
import { useLiveReload } from '../lib/useLive';
import type { Profile, Task } from '../lib/types';

// Week: the current week's tasks across all accounts, overdue first.
export default function Week({ profile }: { profile: Profile }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [weekStart, setWeekStart] = useState(6);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function load() {
    try {
      const [t, s] = await Promise.all([listTasks(), getCompanySettings()]);
      setTasks(t); setWeekStart(s.week_start);
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const days = useMemo(() => weekDays(cairoToday(), weekStart), [weekStart]);
  const weekend = useMemo(() => weekendDays(cairoToday(), weekStart), [weekStart]);
  const start = days[0], end = days[days.length - 1];

  const weekTasks = useMemo(() => sortOverdueFirst(tasks.filter((t) => {
    if (t.status === 'Done') return false;
    const due = t.planned_due;
    const inWeek = due && due >= start && due <= end;
    const late = due && due < cairoToday();
    return inWeek || late;
  })), [tasks, start, end]);

  // Tasks due on Thursday or Friday: outside the working week, listed apart so
  // they are never hidden.
  const weekendTasks = useMemo(() => sortOverdueFirst(tasks.filter((t) => {
    if (t.status === 'Done') return false;
    const due = t.planned_due;
    return !!due && due >= weekend[0] && due <= weekend[weekend.length - 1];
  })), [tasks, weekend]);

  return (
    <div>
      <div className="row">
        <h1 className="grow">Week · {fmtDate(start)} – {fmtDate(end)}</h1>
        <button className={view === 'list' ? 'primary small' : 'small'} onClick={() => setView('list')}>List</button>
        <button className={view === 'board' ? 'primary small' : 'small'} onClick={() => setView('board')}>Board</button>
      </div>
      {error && <div className="error-box">{error}</div>}
      {weekTasks.length === 0 && <EmptyNote>No tasks this week.</EmptyNote>}
      {view === 'list' ? (
        <>
          {weekTasks.map((t) => <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />)}
          {weekendTasks.length > 0 && (
            <>
              <h2>Thursday–Friday (weekend)</h2>
              {weekendTasks.map((t) => <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />)}
            </>
          )}
        </>
      ) : (
        <div className="grid cols4">
          {days.map((d) => (
            <div key={d}>
              <h3>{fmtDate(d)}</h3>
              {weekTasks.filter((t) => t.planned_due === d && !(t.planned_due < cairoToday())).map((t) => (
                <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
              ))}
            </div>
          ))}
          {weekendTasks.length > 0 && (
            <div>
              <h3>Thu–Fri (weekend)</h3>
              {weekendTasks.map((t) => <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />)}
            </div>
          )}
          <div>
            <h3>Late</h3>
            {weekTasks.filter((t) => t.planned_due && t.planned_due < cairoToday()).map((t) => (
              <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
