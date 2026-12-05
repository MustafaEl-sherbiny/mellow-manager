import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listProjects, listTasks, listSections, projectProgress, projectHealth, nearestDue, errMsg } from '../lib/api';
import { fmtDate } from '../lib/dates';
import { ProjectStatusBadge, Progress, Modal, EmptyNote } from '../components/ui';
import type { Profile, Project, Task, Section, ProjectStatus, ProjectType } from '../lib/types';
import { PROJECT_STATUSES } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

export default function Projects({ profile }: { profile: Profile }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [typeFilter, setTypeFilter] = useState<'' | ProjectType>('work');
  const [statusFilter, setStatusFilter] = useState<'' | ProjectStatus>('');
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const isAdmin = profile.role === 'admin';
  const isBoard = profile.job_titles?.name === 'Board member';

  async function load() {
    try {
      const [p, t] = await Promise.all([listProjects(), listTasks()]);
      setProjects(p); setTasks(t);
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const byProject = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.work_project_id) continue;
      m.set(t.work_project_id, [...(m.get(t.work_project_id) ?? []), t]);
    }
    return m;
  }, [tasks]);

  const filtered = projects
    .filter((p) => (!typeFilter || p.type === typeFilter) && (!statusFilter || p.status === statusFilter))
    .filter((p) => p.type === 'work');

  return (
    <div>
      <div className="row">
        <h1 className="grow">Projects</h1>
        {(isAdmin || isBoard) && (
          <button className="primary" onClick={() => setShowCreate(true)}>
            {isAdmin ? 'New project' : 'Propose a project'}
          </button>
        )}
      </div>
      {error && <div className="error-box">{error}</div>}

      <div className="row mb">
        <select style={{ width: 'auto' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as ProjectType | '')}>
          <option value="work">Work projects</option>
          <option value="">All types</option>
        </select>
        <select style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | '')}>
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {filtered.length === 0 && <EmptyNote>No projects yet.</EmptyNote>}
      {filtered.map((p) => {
        const pt = byProject.get(p.id) ?? [];
        const prog = projectProgress(pt);
        const health = projectHealth(pt);
        const due = nearestDue(pt);
        return (
          <div key={p.id} className="card mb" style={{ cursor: 'pointer' }} onClick={() => navigate(`/projects/${p.id}`)}>
            <div className="row">
              <strong className="grow">{p.name}</strong>
              {p.section?.name && <span className="badge type">{p.section.name}</span>}
              <ProjectStatusBadge status={p.status} />
              <span className={`badge ${health === 'Overdue' ? 'late' : 'neutral'}`}>{health}</span>
            </div>
            <div className="small muted mt">
              {p.goal ?? ''}
            </div>
            <div className="row mt">
              <div className="grow"><Progress {...prog} /></div>
              <span className="small muted">Next due: {due ? fmtDate(due) : '—'}</span>
            </div>
          </div>
        );
      })}

      {showCreate && <CreateProjectModal profile={profile} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </div>
  );
}

export function CreateProjectModal({ profile, onClose, onCreated }: { profile: Profile; onClose: () => void; onCreated: (id: string) => void }) {
  const isAdmin = profile.role === 'admin';
  const [name, setName] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [sectionId, setSectionId] = useState('');
  const [goal, setGoal] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [links, setLinks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listSections().then((all) => { setSections(all); setSectionId((cur) => cur || all[0]?.id || ''); }).catch((e) => setError(errMsg(e)));
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (start && end && end < start) throw new Error('End date cannot be before the start date.');
      if (!sectionId) throw new Error('Choose a section first. The manager adds sections from Year Plans.');
      const { data, error } = await supabase.from('projects').insert({
        type: 'work',
        name: name.trim(),
        section_id: sectionId,
        goal: goal.trim() || null,
        status: isAdmin ? 'Planned' : 'Proposed',
        start_date: start || null,
        end_date: end || null,
        supervisor_id: profile.id,
        drive_links: isAdmin ? (links.trim() || null) : null,
      }).select('id').single();
      if (error) throw error;
      onCreated(data.id);
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return (
    <Modal title={isAdmin ? 'New work project' : 'Propose a project'} onClose={onClose}>
      <form onSubmit={create}>
        <label>Name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. The Cat and the Mouse song" />
        <label>Section</label>
        <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} required>
          {sections.length === 0 && <option value="">No sections yet</option>}
          {sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
        </select>
        <label>Goal (one sentence)</label>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} />
        <div className="row">
          <div className="grow"><label>Start date</label><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="grow"><label>End date</label><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        </div>
        {isAdmin && (
          <>
            <label>Drive links (paste one or more, optional)</label>
            <textarea rows={2} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://drive.google.com/..." />
          </>
        )}
        {!isAdmin && <p className="small muted">Your proposal is sent as "Proposed". The manager reviews it.</p>}
        {error && <div className="error-box">{error}</div>}
        <button className="primary mt" style={{ width: '100%' }} disabled={busy}>{busy ? 'Saving…' : isAdmin ? 'Create project' : 'Send proposal'}</button>
      </form>
    </Modal>
  );
}
