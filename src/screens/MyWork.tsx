import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listTasks, getCompanySettings, errMsg, isLate } from '../lib/api';
import { cairoToday, weekDays, weekendDays } from '../lib/dates';
import { sortOverdueFirst, TaskRow, EmptyNote } from '../components/ui';
import type { Profile, Task } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

// My Work: the account's tasks in overdue / today / this week / later,
// with Mark done on each.
export default function MyWork({ profile }: { profile: Profile }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [weekStart, setWeekStart] = useState(6);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function load() {
    try {
      const [t, s] = await Promise.all([listTasks(), getCompanySettings()]);
      setTasks(t.filter((x) => x.assignee_id === profile.id));
      setWeekStart(s.week_start);
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const today = cairoToday();
  const days = weekDays(today, weekStart);
  const weekend = weekendDays(today, weekStart);
  const wStart = days[0], wEnd = days[days.length - 1];
  const weStart = weekend[0], weEnd = weekend[weekend.length - 1];

  const open = tasks.filter((t) => t.status !== 'Done');
  const groups: [string, Task[]][] = [
    ['Overdue', sortOverdueFirst(open.filter(isLate))],
    ['Today', open.filter((t) => !isLate(t) && t.planned_due === today)],
    ['This week', open.filter((t) => !isLate(t) && t.planned_due && t.planned_due > today && t.planned_due <= wEnd && t.planned_due >= wStart)],
    ['Weekend', open.filter((t) => !isLate(t) && t.planned_due && t.planned_due >= weStart && t.planned_due <= weEnd)],
    ['Later', open.filter((t) => !isLate(t) && (!t.planned_due || t.planned_due > weEnd) && !(t.planned_due && t.planned_due >= weStart && t.planned_due <= weEnd))],
  ];

  async function markDone(t: Task) {
    await supabase.from('tasks').update({ status: 'Done' }).eq('id', t.id);
    load();
  }

  return (
    <div>
      <h1>My Work</h1>
      {error && <div className="error-box">{error}</div>}
      {groups.map(([label, list]) => (
        <div key={label}>
          <h2>{label} ({list.length})</h2>
          {list.length === 0 ? <EmptyNote>Nothing here.</EmptyNote> : list.map((t) => (
            <TaskRow key={t.id} task={t}
              onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)}
              action={<button className="primary small" onClick={() => markDone(t)}>Mark done</button>} />
          ))}
        </div>
      ))}
    </div>
  );
}
