import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listTasks, errMsg, isLate, overdueDays } from '../lib/api';
import { TaskRow, EmptyNote } from '../components/ui';
import type { Profile, Task } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

// Overdue: every task past its planned delivery and not done, oldest first,
// with days late and the assignee.
export default function Overdue({ profile }: { profile: Profile }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function load() {
    try { setTasks(await listTasks()); } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const late = tasks.filter(isLate).sort((a, b) => (a.planned_due! < b.planned_due! ? -1 : 1));

  return (
    <div>
      <h1>Overdue ({late.length})</h1>
      {error && <div className="error-box">{error}</div>}
      {late.length === 0 && <EmptyNote>Nothing is overdue. 🎉</EmptyNote>}
      {late.map((t) => (
        <div key={t.id} className="row">
          <span className="badge late">{overdueDays(t)} {overdueDays(t) === 1 ? 'day' : 'days'} overdue</span>
          <div className="grow">
            <TaskRow task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
          </div>
        </div>
      ))}
    </div>
  );
}
