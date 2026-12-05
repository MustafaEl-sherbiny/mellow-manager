import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listTasks, listProfiles, listProjects, projectProgress, driveLinks, errMsg } from '../lib/api';
import { fmtDate, fmtDateTime } from '../lib/dates';
import { ProjectStatusBadge, TaskStatusBadge, LateBadge, Progress, Modal, EmptyNote, TaskDates } from '../components/ui';
import type { Profile, Project, Task, Comment, Activity, Priority, TaskStatus } from '../lib/types';
import { PRIORITIES, PROJECT_STATUSES, MONTH_NAMES } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

export default function WorkProject({ profile }: { profile: Profile }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isAdmin = profile.role === 'admin';

  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [monthProjects, setMonthProjects] = useState<Project[]>([]);
  const [linkedMonthIds, setLinkedMonthIds] = useState<string[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [taskTitles, setTaskTitles] = useState<Record<string, string>>({});
  const [activity, setActivity] = useState<Activity[]>([]);
  const [error, setError] = useState('');
  const [showTask, setShowTask] = useState<false | Task | 'new'>(false);
  const [showLinks, setShowLinks] = useState(false);
  const [showMonths, setShowMonths] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [commentText, setCommentText] = useState('');

  async function load() {
    if (!id) return;
    try {
      const [workProjects, allTasks, profs, months, { data: links }] = await Promise.all([
        listProjects('work'),
        listTasks(),
        listProfiles(),
        listProjects('month'),
        supabase.from('project_months').select('month_project_id').eq('project_id', id),
      ]);
      const proj = workProjects.find((x) => x.id === id) ?? null;
      setProject(proj);
      const ptasks = allTasks.filter((t) => t.work_project_id === id);
      setTasks(ptasks);
      setPeople(profs.filter((x) => x.status === 'active'));
      setMonthProjects(months);
      setLinkedMonthIds((links ?? []).map((l) => l.month_project_id));
      // include soft-deleted tasks so their history and the delete entry stay visible
      const { data: allTaskIds } = await supabase.from('tasks').select('id, title').eq('work_project_id', id);
      const ids = [id, ...(allTaskIds ?? []).map((t) => t.id)];
      setTaskTitles(Object.fromEntries((allTaskIds ?? []).map((t) => [t.id, t.title])));
      const { data: acts } = await supabase.from('activities').select('*, actor:profiles(id,name)')
        .in('entity_id', ids).order('created_at', { ascending: false }).limit(50);
      setActivity((acts ?? []) as Activity[]);
      const taskIds = (allTaskIds ?? []).map((t) => t.id);
      const cq = supabase.from('comments').select('*, author:profiles(id,name)').is('deleted_at', null).order('created_at', { ascending: false });
      const { data: cmts } = await (taskIds.length > 0
        ? cq.or(`project_id.eq.${id},task_id.in.(${taskIds.join(',')})`)
        : cq.eq('project_id', id));
      setComments((cmts ?? []) as Comment[]);
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, [id]);
  useLiveReload(load);

  const stageOrder = useMemo(() => (project?.section?.stages ?? []).map((st) => st.name), [project]);

  const orderedTasks = useMemo(() => {
    const idx = (t: Task) => {
      const i = stageOrder.indexOf(t.stage ?? '');
      return i === -1 ? 999 : i;
    };
    return [...tasks].sort((a, b) => idx(a) - idx(b) || (a.planned_due ?? '9999').localeCompare(b.planned_due ?? '9999'));
  }, [tasks, stageOrder]);

  if (!project) return <div>{error ? <div className="error-box">{error}</div> : 'Loading…'}</div>;

  const prog = projectProgress(tasks);

  async function markDone(t: Task) {
    await supabase.from('tasks').update({ status: 'Done' }).eq('id', t.id);
    load();
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    await supabase.from('comments').insert({ project_id: project!.id, author_id: profile.id, body: commentText.trim() });
    setCommentText('');
    load();
  }

  return (
    <div>
      <button className="small" onClick={() => navigate('/projects')}>← Projects</button>
      <div className="row mt">
        <h1 className="grow" style={{ margin: 0 }}>{project.name}</h1>
        {project.section?.name && <span className="badge type">{project.section.name}</span>}
        <ProjectStatusBadge status={project.status} />
      </div>
      {project.goal && <p className="muted">{project.goal}</p>}
      <p className="small muted">
        {fmtDate(project.start_date)} → {fmtDate(project.end_date)}
        {' · '}Supervisor: {profile.role === 'admin' ? 'Manager' : 'Manager'}
      </p>

      <div className="row mb">
        <div className="grow"><Progress {...prog} /></div>
        {isAdmin && <>
          <button className="small" onClick={() => setShowEdit(true)}>Edit project</button>
          <button className="small" onClick={() => setShowMonths(true)}>Linked months ({linkedMonthIds.length})</button>
        </>}
      </div>

      <div className="card mb">
        <div className="row">
          <h2 className="grow" style={{ margin: 0 }}>Drive Links</h2>
          {isAdmin && <button className="small" onClick={() => setShowLinks(true)}>Edit</button>}
        </div>
        {driveLinks(project.drive_links).length === 0
          ? <EmptyNote>No Drive links yet.</EmptyNote>
          : driveLinks(project.drive_links).map((l) => (
            <div key={l} className="mt"><a href={l} target="_blank" rel="noreferrer">{l}</a></div>
          ))}
      </div>

      <div className="row">
        <h2 className="grow">Tasks</h2>
        {isAdmin && <button className="primary small" onClick={() => setShowTask('new')}>Add task</button>}
      </div>
      {orderedTasks.length === 0 && <EmptyNote>No tasks yet. Tasks also appear here automatically when added to this project in the Year Plan.</EmptyNote>}
      {orderedTasks.map((t) => (
        <div key={t.id} className="card taskcard mb" style={{ padding: 12 }}>
          <div className="body">
            <div className="row">
              <strong className="grow">{t.stage ? `${t.stage} — ` : ''}{t.title}</strong>
              <TaskStatusBadge status={t.status} />
              <LateBadge task={t} />
              {t.priority !== 'Medium' && <span className="badge neutral">{t.priority}</span>}
            </div>
            <div className="small muted mt">
              {t.assignee?.name ?? 'Unassigned'} · <TaskDates task={t} />
            </div>
            {t.notes && <div className="small mt">{t.notes}</div>}
            {t.description && <div className="small muted mt">{t.description}</div>}
          </div>
          <div className="row" style={{ flexDirection: 'column', gap: 6 }}>
            {t.status !== 'Done' && t.assignee_id === profile.id && (
              <button className="primary small" onClick={() => markDone(t)}>Mark done</button>
            )}
            {isAdmin && <button className="small" onClick={() => setShowTask(t)}>Edit</button>}
            {isAdmin && t.status === 'Done' && <ReopenButton task={t} onDone={load} />}
          </div>
        </div>
      ))}

      <h2>Comments</h2>
      {comments.map((c) => (
        <div key={c.id} className="card mb" style={{ padding: 10 }}>
          <div className="small muted">
            {c.author?.name ?? '—'} · {fmtDateTime(c.created_at)}
            {c.task_id ? ` · on task "${taskTitles[c.task_id] ?? 'deleted task'}"` : ''}
          </div>
          <div>{c.body}</div>
        </div>
      ))}
      <form onSubmit={addComment} className="row">
        <input className="grow" value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write a comment…" />
        <button className="primary">Post</button>
      </form>

      <h2>Activity</h2>
      {activity.length === 0 ? <EmptyNote>No activity yet.</EmptyNote> : (
        <div className="card">
          {activity.map((a) => (
            <div key={a.id} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}>
              <span className="muted">{fmtDateTime(a.created_at)}</span>{' — '}
              <strong>{a.actor?.name ?? 'System'}</strong>{' '}
              {a.change_type === 'create' ? 'created' : a.change_type === 'delete' ? 'deleted' : 'updated'}{' '}
              {a.entity_type === 'tasks' ? 'task' : a.entity_type === 'projects' ? 'project' : a.entity_type}
              {a.entity_type === 'tasks' && taskTitles[a.entity_id] ? ` "${taskTitles[a.entity_id]}"` : ''}
              {' '}<ActivityDiff a={a} people={people} months={monthProjects} />
            </div>
          ))}
        </div>
      )}

      {showTask !== false && (
        <TaskModal
          profile={profile} project={project} task={showTask === 'new' ? null : showTask}
          people={people} monthProjects={monthProjects} linkedMonthIds={linkedMonthIds}
          onClose={() => setShowTask(false)} onSaved={() => { setShowTask(false); load(); }}
        />
      )}
      {showLinks && <LinksModal project={project} onClose={() => setShowLinks(false)} onSaved={() => { setShowLinks(false); load(); }} />}
      {showMonths && (
        <MonthsModal project={project} monthProjects={monthProjects} linkedMonthIds={linkedMonthIds}
          onClose={() => setShowMonths(false)} onSaved={() => { setShowMonths(false); load(); }} />
      )}
      {showEdit && <EditProjectModal project={project} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); load(); }} />}
    </div>
  );
}

function ActivityDiff({ a, people, months }: { a: Activity; people: Profile[]; months: Project[] }) {
  if (a.change_type !== 'update' || !a.before || !a.after) return null;
  const keys = ['title', 'name', 'status', 'assignee_id', 'planned_start', 'planned_due', 'actual_start', 'actual_due', 'notes', 'priority', 'stage', 'goal', 'start_date', 'end_date', 'month_project_id'];
  const changes = keys.filter((k) => JSON.stringify(a.before![k]) !== JSON.stringify(a.after![k]));
  if (changes.length === 0) return null;
  const person = (id: unknown) => (typeof id === 'string' ? people.find((p) => p.id === id)?.name ?? 'someone' : '—');
  const month = (id: unknown) => {
    if (typeof id !== 'string') return '—';
    const m = months.find((x) => x.id === id);
    return m ? `${MONTH_NAMES[(m.month ?? 1) - 1]} ${m.year_plan?.year ?? ''}` : 'a month';
  };
  const fmt = (k: string, v: unknown) => {
    if (v == null || v === '') return '—';
    if (k === 'assignee_id') return person(v);
    if (k === 'month_project_id') return month(v);
    return String(v);
  };
  const label = (k: string) => (k === 'assignee_id' ? 'assignee' : k === 'month_project_id' ? 'month' : k.replace(/_/g, ' '));
  return <span className="muted">({changes.map((k) => `${label(k)}: ${fmt(k, a.before![k])} → ${fmt(k, a.after![k])}`).join(', ')})</span>;
}

export function ReopenButton({ task, onDone }: { task: Task; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button className="small danger" onClick={() => setOpen(true)}>Reopen</button>
      {open && (
        <Modal title="Reopen task" onClose={() => setOpen(false)}>
          <p className="small muted">Reopening "{task.title}" returns it to In progress and notifies the assignee. A comment is required.</p>
          <label>Comment</label>
          <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          {error && <div className="error-box">{error}</div>}
          <button className="primary mt" style={{ width: '100%' }} disabled={busy} onClick={async () => {
            setBusy(true); setError('');
            const { error } = await supabase.rpc('reopen_task', { p_task_id: task.id, p_comment: comment });
            setBusy(false);
            if (error) setError(error.message); else { setOpen(false); onDone(); }
          }}>Reopen</button>
        </Modal>
      )}
    </>
  );
}

function LinksModal({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(project.drive_links ?? '');
  return (
    <Modal title="Drive Links" onClose={onClose}>
      <p className="small muted">Paste one or more Google Drive links. Everyone on the team can open them.</p>
      <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://drive.google.com/..." />
      <button className="primary mt" style={{ width: '100%' }} onClick={async () => {
        await supabase.from('projects').update({ drive_links: text.trim() || null }).eq('id', project.id);
        onSaved();
      }}>Save</button>
    </Modal>
  );
}

function MonthsModal({ project, monthProjects, linkedMonthIds, onClose, onSaved }: {
  project: Project; monthProjects: Project[]; linkedMonthIds: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(linkedMonthIds);
  const [error, setError] = useState('');
  const years = [...new Set(monthProjects.map((m) => m.year_plan?.year ?? 0))].sort();
  const [year, setYear] = useState(years[years.length - 1] ?? 0);
  const monthsOfYear = monthProjects.filter((m) => (m.year_plan?.year ?? 0) === year).sort((a, b) => (a.month ?? 0) - (b.month ?? 0));

  // Phase 1: links stay within a single year. If existing links exist, lock to their year.
  useEffect(() => {
    const linked = monthProjects.filter((m) => linkedMonthIds.includes(m.id));
    if (linked.length > 0) setYear(linked[0].year_plan?.year ?? year);
  }, []);

  async function save() {
    setError('');
    const toAdd = selected.filter((x) => !linkedMonthIds.includes(x));
    const toRemove = linkedMonthIds.filter((x) => !selected.includes(x));
    for (const m of toAdd) {
      const { error } = await supabase.from('project_months').insert({ project_id: project.id, month_project_id: m });
      if (error) { setError(error.message); return; }
    }
    for (const m of toRemove) {
      await supabase.from('project_months').delete().eq('project_id', project.id).eq('month_project_id', m);
    }
    onSaved();
  }

  return (
    <Modal title="Linked months" onClose={onClose}>
      <p className="small muted">A work project links to one or more months within a single year.</p>
      {years.length > 1 && linkedMonthIds.length === 0 && (
        <select style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      )}
      <div className="mt">
        {monthsOfYear.map((m) => (
          <label key={m.id} className="row" style={{ fontWeight: 400, margin: '4px 0' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={selected.includes(m.id)}
              onChange={(e) => setSelected(e.target.checked ? [...selected, m.id] : selected.filter((x) => x !== m.id))} />
            {MONTH_NAMES[(m.month ?? 1) - 1]} {m.year_plan?.year}
          </label>
        ))}
      </div>
      {error && <div className="error-box">{error}</div>}
      <button className="primary mt" style={{ width: '100%' }} onClick={save}>Save</button>
    </Modal>
  );
}

function EditProjectModal({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(project.name);
  const [goal, setGoal] = useState(project.goal ?? '');
  const [status, setStatus] = useState(project.status);
  const [start, setStart] = useState(project.start_date ?? '');
  const [end, setEnd] = useState(project.end_date ?? '');
  const [error, setError] = useState('');
  return (
    <Modal title="Edit project" onClose={onClose}>
      <label>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <label>Goal</label>
      <input value={goal} onChange={(e) => setGoal(e.target.value)} />
      <label>Status</label>
      <select value={status} onChange={(e) => setStatus(e.target.value as Project['status'])}>
        {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select>
      <div className="row">
        <div className="grow"><label>Start date</label><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className="grow"><label>End date</label><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      {error && <div className="error-box">{error}</div>}
      <button className="primary mt" style={{ width: '100%' }} onClick={async () => {
        if (start && end && end < start) { setError('End date cannot be before the start date.'); return; }
        const { error } = await supabase.from('projects').update({
          name: name.trim(), goal: goal.trim() || null, status,
          start_date: start || null, end_date: end || null,
        }).eq('id', project.id);
        if (error) { setError(error.message); return; }
        onSaved();
      }}>Save</button>
      <button className="danger mt" style={{ width: '100%' }} onClick={async () => {
        if (!confirm('Delete this project? Its tasks stay in their months.')) return;
        await supabase.from('projects').update({ deleted_at: new Date().toISOString() }).eq('id', project.id);
        history.back();
      }}>Delete project</button>
    </Modal>
  );
}

export function TaskModal({ profile, project, task, people, monthProjects, linkedMonthIds, onClose, onSaved }: {
  profile: Profile;
  project: Project;
  task: Task | null;
  people: Profile[];
  monthProjects: Project[];
  linkedMonthIds: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const stages = (project.section?.stages ?? []).map((st) => st.name);
  const [title, setTitle] = useState(task?.title ?? '');
  const [stage, setStage] = useState(task?.stage ?? stages[0] ?? '');
  const [assignee, setAssignee] = useState(task?.assignee_id ?? '');
  const [pStart, setPStart] = useState(task?.planned_start ?? '');
  const [pDue, setPDue] = useState(task?.planned_due ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'Medium');
  const [desc, setDesc] = useState(task?.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'Idea');
  const [monthId, setMonthId] = useState(task?.month_project_id ?? linkedMonthIds[0] ?? '');
  const [moveReason, setMoveReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const linked = monthProjects.filter((m) => linkedMonthIds.includes(m.id) || m.id === task?.month_project_id)
    .sort((a, b) => (a.year_plan?.year ?? 0) - (b.year_plan?.year ?? 0) || (a.month ?? 0) - (b.month ?? 0));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (!monthId) throw new Error('Link the project to a month first (Linked months).');
      if (stages.length > 0 && !stage) throw new Error('Choose a stage for this task.');
      if (pStart && pDue && pStart > pDue) throw new Error('Planned start cannot be after planned delivery.');
      const payload = {
        title: title.trim(), stage: stage || null,
        assignee_id: assignee || null,
        planned_start: pStart || null, planned_due: pDue || null,
        notes: notes.trim() || null, priority, description: desc.trim() || null,
        status,
      };
      if (task) {
        const moved = monthId !== task.month_project_id;
        const { error } = await supabase.from('tasks').update({ ...payload, month_project_id: monthId }).eq('id', task.id);
        if (error) throw error;
        if (moved) {
          await supabase.from('comments').insert({
            task_id: task.id, author_id: profile.id,
            body: `Moved to another month${moveReason.trim() ? `: ${moveReason.trim()}` : ''}`,
          });
        }
      } else {
        const { error } = await supabase.from('tasks').insert({
          ...payload, work_project_id: project.id, month_project_id: monthId,
        });
        if (error) throw error;
      }
      onSaved();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <Modal title={task ? 'Edit task' : 'Add task'} onClose={onClose}>
      <form onSubmit={save}>
        <label>Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        {stages.length > 0 && (
          <>
            <label>Stage</label>
            <select value={stage} onChange={(e) => setStage(e.target.value)} required>
              {stages.map((s) => <option key={s}>{s}</option>)}
            </select>
          </>
        )}
        <label>Assignee (one person)</label>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Unassigned</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name || p.email}</option>)}
        </select>
        <div className="row">
          <div className="grow"><label>Planned start</label><input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} />
            <span className="tiny muted">{pStart ? fmtDate(pStart) : ''}</span></div>
          <div className="grow"><label>Planned delivery</label><input type="date" value={pDue} onChange={(e) => setPDue(e.target.value)} />
            <span className="tiny muted">{pDue ? fmtDate(pDue) : ''}</span></div>
        </div>
        <div className="row">
          <div className="grow"><label>Priority</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          </div>
          <div className="grow"><label>Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              <option>Idea</option><option>Ready</option><option>In progress</option><option>Done</option>
            </select>
          </div>
        </div>
        <label>Month</label>
        <select value={monthId} onChange={(e) => setMonthId(e.target.value)}>
          <option value="">—</option>
          {linked.map((m) => <option key={m.id} value={m.id}>{MONTH_NAMES[(m.month ?? 1) - 1]} {m.year_plan?.year}</option>)}
        </select>
        {task && monthId !== task.month_project_id && (
          <>
            <label>Reason for moving (optional, logged in activity)</label>
            <input value={moveReason} onChange={(e) => setMoveReason(e.target.value)} />
          </>
        )}
        <label>Notes</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label>Description</label>
        <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
        {error && <div className="error-box">{error}</div>}
        <button className="primary mt" style={{ width: '100%' }} disabled={busy}>{busy ? 'Saving…' : 'Save task'}</button>
        {task && (
          <button type="button" className="danger mt" style={{ width: '100%' }} onClick={async () => {
            if (!confirm('Delete this task?')) return;
            await supabase.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', task.id);
            onSaved();
          }}>Delete task</button>
        )}
      </form>
    </Modal>
  );
}
