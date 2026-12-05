import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listTasks, errMsg, projectProgress } from '../lib/api';
import { fmtDate } from '../lib/dates';
import { ProjectStatusBadge, Progress, EmptyNote, TaskRow, Modal } from '../components/ui';
import type { Profile, Project, Task } from '../lib/types';
import { MONTH_NAMES, PROJECT_STATUSES } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

// Month project: what ships and what starts this month, across all projects,
// with the linked work projects.
export default function MonthProject({ profile }: { profile: Profile }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isAdmin = profile.role === 'admin';
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [linked, setLinked] = useState<Project[]>([]);
  const [error, setError] = useState('');
  const [showEdit, setShowEdit] = useState(false);

  async function load() {
    if (!id) return;
    try {
      const [{ data: p }, allTasks, { data: links }] = await Promise.all([
        supabase.from('projects').select('*, year_plan:year_plans(year)').eq('id', id).single(),
        listTasks(),
        supabase.from('project_months').select('project_id, project:projects!project_months_project_id_fkey(*)').eq('month_project_id', id),
      ]);
      setProject(p as Project);
      setTasks(allTasks.filter((t) => t.month_project_id === id));
      setLinked(((links ?? []) as unknown as { project: Project }[]).map((l) => l.project).filter((x) => x && !x.deleted_at));
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, [id]);
  useLiveReload(load);

  const shipping = useMemo(() => tasks.filter((t) => t.status !== 'Done'), [tasks]);
  const doneTasks = useMemo(() => tasks.filter((t) => t.status === 'Done'), [tasks]);

  if (!project) return <div>{error ? <div className="error-box">{error}</div> : 'Loading…'}</div>;

  const label = `${MONTH_NAMES[(project.month ?? 1) - 1]} ${project.year_plan?.year ?? ''}`;

  return (
    <div>
      <button className="small" onClick={() => navigate('/plans')}>← Year Plans</button>
      <div className="row mt">
        <h1 className="grow" style={{ margin: 0 }}>{project.name || label}</h1>
        <ProjectStatusBadge status={project.status} />
        {isAdmin && <button className="small" onClick={() => setShowEdit(true)}>Edit month</button>}
      </div>
      {project.goal && <p className="muted">{project.goal}</p>}

      <h2>Work projects linked to {label}</h2>
      {linked.length === 0 && <EmptyNote>No work projects linked to this month yet. Link them from the work project or from the Year Plan.</EmptyNote>}
      {linked.map((p) => {
        const pt = tasks.filter((t) => t.work_project_id === p.id);
        return (
          <div key={p.id} className="card mb" style={{ cursor: 'pointer' }} onClick={() => navigate(`/projects/${p.id}`)}>
            <div className="row">
              <strong className="grow">{p.name}</strong>
              {p.section?.name && <span className="badge type">{p.section.name}</span>}
              <ProjectStatusBadge status={p.status} />
            </div>
            <div className="mt"><Progress {...projectProgress(pt)} /></div>
          </div>
        );
      })}

      <h2>Shipping and in progress this month ({shipping.length})</h2>
      {shipping.map((t) => (
        <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
      ))}
      {shipping.length === 0 && <EmptyNote>Nothing open.</EmptyNote>}

      <h2>Done this month ({doneTasks.length})</h2>
      {doneTasks.map((t) => (
        <TaskRow key={t.id} task={t} onOpen={() => t.work_project_id && navigate(`/projects/${t.work_project_id}`)} />
      ))}
      {doneTasks.length === 0 && <EmptyNote>Nothing done yet.</EmptyNote>}

      {showEdit && (
        <Modal title="Edit month" onClose={() => setShowEdit(false)}>
          <EditMonthForm project={project} onSaved={() => { setShowEdit(false); load(); }} />
        </Modal>
      )}
    </div>
  );
}

function EditMonthForm({ project, onSaved }: { project: Project; onSaved: () => void }) {
  const [name, setName] = useState(project.name);
  const [goal, setGoal] = useState(project.goal ?? '');
  const [status, setStatus] = useState(project.status);
  return (
    <div>
      <label>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <label>Goal</label>
      <input value={goal} onChange={(e) => setGoal(e.target.value)} />
      <label>Status</label>
      <select value={status} onChange={(e) => setStatus(e.target.value as Project['status'])}>
        {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select>
      <button className="primary mt" style={{ width: '100%' }} onClick={async () => {
        await supabase.from('projects').update({ name: name.trim(), goal: goal.trim() || null, status }).eq('id', project.id);
        onSaved();
      }}>Save</button>
    </div>
  );
}
