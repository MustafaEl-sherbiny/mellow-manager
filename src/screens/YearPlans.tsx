import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { listProjects, listTasks, listSections, errMsg, delayDays, overdueDays, projectedFinish, isLate } from '../lib/api';
import { fmtDate } from '../lib/dates';
import { TaskStatusBadge, LateBadge, EmptyNote, Modal } from '../components/ui';
import type { Profile, Project, Task, YearPlan, Section } from '../lib/types';
import { MONTH_NAMES } from '../lib/types';
import { useLiveReload } from '../lib/useLive';

// Year Plans: each year named after itself, 12 independent months. A month holds
// sections (Songs, Stories, YouTube, plus any the manager adds), each section
// holds its own ordered stages, and under each stage a row per work. Rows ARE
// tasks: editing here edits the task, and rows appear as tasks on the linked
// work project. Only the manager edits; everyone else reads. The project is
// chosen from a dropdown of open work projects (not Completed / not Cancelled),
// never typed.

export default function YearPlans({ profile }: { profile: Profile }) {
  const [plans, setPlans] = useState<YearPlan[]>([]);
  const [openPlan, setOpenPlan] = useState<YearPlan | null>(null);
  const [months, setMonths] = useState<Project[]>([]);
  const [workProjects, setWorkProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [error, setError] = useState('');
  const [showAddYear, setShowAddYear] = useState(false);
  const navigate = useNavigate();
  const isAdmin = profile.role === 'admin';

  async function load() {
    try {
      const [{ data: yp }, mp, wp, t, sec] = await Promise.all([
        supabase.from('year_plans').select('*').is('deleted_at', null).order('year'),
        listProjects('month'), listProjects('work'), listTasks(), listSections(),
      ]);
      setPlans((yp ?? []) as YearPlan[]);
      setMonths(mp); setWorkProjects(wp); setTasks(t); setSections(sec);
      if (!openPlan && yp && yp.length > 0) {
        const cur = (yp as YearPlan[]).find((p) => p.year === new Date().getFullYear()) ?? (yp as YearPlan[])[0];
        setOpenPlan(cur);
      } else if (openPlan) {
        setOpenPlan((yp as YearPlan[]).find((p) => p.id === openPlan.id) ?? null);
      }
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);
  useLiveReload(load);

  const planMonths = useMemo(() => months
    .filter((m) => m.year_plan_id === openPlan?.id)
    .sort((a, b) => (a.month ?? 0) - (b.month ?? 0)), [months, openPlan]);

  const openWork = workProjects.filter((p) => p.status !== 'Completed' && p.status !== 'Cancelled');

  // ---- sections and stages: the manager's own lists ----
  // Names are typed in a small dialog rather than a browser prompt, so it looks
  // like the rest of the app and can be driven by a keyboard or a tester.
  type Naming = { title: string; label: string; value: string; save: (v: string) => Promise<string | null> };
  const [naming, setNaming] = useState<Naming | null>(null);

  async function saveSectionName(id: string | null, value: string): Promise<string | null> {
    const name = value.trim();
    if (!name) return 'Type a name.';
    const res = id
      ? await supabase.from('sections').update({ name }).eq('id', id)
      : await supabase.from('sections').insert({ name, position: (sections[sections.length - 1]?.position ?? 0) + 1 });
    if (res.error) return res.error.message;
    await load();
    return null;
  }

  async function saveStageName(section: Section, stageId: string | null, value: string): Promise<string | null> {
    const name = value.trim();
    if (!name) return 'Type a name.';
    const res = stageId
      ? await supabase.from('section_stages').update({ name }).eq('id', stageId)
      : await supabase.from('section_stages').insert({ section_id: section.id, name, position: (section.stages[section.stages.length - 1]?.position ?? 0) + 1 });
    if (res.error) return res.error.message;
    await load();
    return null;
  }

  async function removeSection(section: Section) {
    if (!window.confirm(`Remove the section "${section.name}"? A section that still has work projects cannot be removed.`)) return;
    setError('');
    const { error } = await supabase.from('sections').update({ deleted_at: new Date().toISOString() }).eq('id', section.id);
    if (error) setError(error.message); else load();
  }

  async function removeStage(stage: { id: string; name: string }) {
    if (!window.confirm(`Remove the stage "${stage.name}"? A stage that still has plan rows cannot be removed.`)) return;
    setError('');
    const { error } = await supabase.from('section_stages').update({ deleted_at: new Date().toISOString() }).eq('id', stage.id);
    if (error) setError(error.message); else load();
  }

  return (
    <div>
      <div className="row">
        <h1 className="grow">Year Plans</h1>
        {isAdmin && (
          <button className="small" onClick={() => setNaming({
            title: 'Add section', label: 'Section name', value: '',
            save: (v) => saveSectionName(null, v),
          })}>+ Add section</button>
        )}
        {isAdmin && <button className="primary" onClick={() => setShowAddYear(true)}>Add year</button>}
      </div>
      {error && <div className="error-box">{error}</div>}

      <div className="row mb">
        {plans.map((p) => (
          <button key={p.id} className={openPlan?.id === p.id ? 'primary' : ''} onClick={() => setOpenPlan(p)}>
            {p.name}
          </button>
        ))}
      </div>

      {openPlan && planMonths.map((m) => (
        <MonthBlock
          key={m.id} month={m} isAdmin={isAdmin}
          tasks={tasks.filter((t) => t.month_project_id === m.id)}
          sections={sections}
          openWork={openWork}
          navigate={navigate}
          onChanged={load}
          onAddStage={(section) => setNaming({
            title: `Add stage in ${section.name}`, label: 'Stage name', value: '',
            save: (v) => saveStageName(section, null, v),
          })}
          onRenameStage={(section, stage) => setNaming({
            title: `Rename stage in ${section.name}`, label: 'Stage name', value: stage.name,
            save: (v) => saveStageName(section, stage.id, v),
          })}
          onRemoveStage={removeStage}
          onRenameSection={(section) => setNaming({
            title: 'Rename section', label: 'Section name', value: section.name,
            save: (v) => saveSectionName(section.id, v),
          })}
          onRemoveSection={removeSection}
        />
      ))}

      {sections.length === 0 && <EmptyNote>No sections yet. The manager can add one with "+ Add section".</EmptyNote>}

      {naming && (
        <NameModal title={naming.title} label={naming.label} initial={naming.value}
          onClose={() => setNaming(null)} onSave={naming.save} />
      )}

      {showAddYear && (
        <Modal title="Add year" onClose={() => setShowAddYear(false)}>
          <AddYearForm plans={plans} onDone={() => { setShowAddYear(false); load(); }} />
        </Modal>
      )}
    </div>
  );
}

function AddYearForm({ plans, onDone }: { plans: YearPlan[]; onDone: () => void }) {
  const maxYear = Math.max(...plans.map((p) => p.year), 0);
  const nextYear = maxYear + 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div>
      <p>Only the next year in order can be added: <strong>{nextYear} Plan</strong>.</p>
      {error && <div className="error-box">{error}</div>}
      <button className="primary" disabled={busy} style={{ width: '100%' }} onClick={async () => {
        setBusy(true); setError('');
        const { error } = await supabase.from('year_plans').insert({ year: nextYear, name: `${nextYear} Plan` });
        setBusy(false);
        if (error) setError(error.message); else onDone();
      }}>Add {nextYear} Plan</button>
    </div>
  );
}

function MonthBlock({ month, tasks, sections, openWork, isAdmin, navigate, onChanged,
  onAddStage, onRenameStage, onRemoveStage, onRenameSection, onRemoveSection }: {
  month: Project; tasks: Task[]; sections: Section[]; openWork: Project[]; isAdmin: boolean;
  navigate: ReturnType<typeof useNavigate>; onChanged: () => void;
  onAddStage: (s: Section) => void;
  onRenameStage: (section: Section, stage: { id: string; name: string }) => void;
  onRemoveStage: (s: { id: string; name: string }) => void;
  onRenameSection: (s: Section) => void;
  onRemoveSection: (s: Section) => void;
}) {
  return (
    <div className="card mb">
      <div className="row">
        <h2 className="grow" style={{ margin: 0 }}>
          {MONTH_NAMES[(month.month ?? 1) - 1]} {month.year_plan?.year ?? ''}
        </h2>
        <button className="small" onClick={() => navigate(`/months/${month.id}`)}>Open month</button>
      </div>
      {sections.map((section) => {
        const blockTasks = tasks.filter((t) => t.work_project?.section_id === section.id);
        return (
          <div key={section.id} className="planblock mt">
            <header className="row" style={{ gap: 6 }}>
              <span className="grow">{section.name}</span>
              {isAdmin && (
                <>
                  <button className="small" onClick={() => onAddStage(section)}>+ Add stage</button>
                  <button className="small" onClick={() => onRenameSection(section)}>Rename</button>
                  <button className="small danger" onClick={() => onRemoveSection(section)}>Remove</button>
                </>
              )}
            </header>
            <div className="small muted phonefields" style={{ padding: '6px 12px 0' }}>
              Each row shows planned start, planned delivery, actual start, actual end, status, delay and notes.
            </div>
            {section.stages.length === 0 && (
              <div className="small muted" style={{ padding: '6px 12px' }}>No stages in this section yet.</div>
            )}
            {section.stages.map((stage) => (
              <StageRows
                key={stage.id} month={month} stage={stage.name}
                rows={blockTasks.filter((t) => t.stage === stage.name)}
                openWork={openWork.filter((p) => p.section_id === section.id)}
                isAdmin={isAdmin} navigate={navigate} onChanged={onChanged}
                onRenameStage={() => onRenameStage(section, stage)} onRemoveStage={() => onRemoveStage(stage)}
              />
            ))}
            {/* Rows saved without a stage (or with a stage this section no longer
                has) get their own group, so they are never invisible. */}
            {section.stages.length > 0 && (() => {
              const names = new Set(section.stages.map((st) => st.name));
              const unstaged = blockTasks.filter((t) => !t.stage || !names.has(t.stage));
              return (
                <div className="planstage">
                  <header className="row" style={{ gap: 6 }}>
                    <span className="grow">No stage</span>
                  </header>
                  <PlanHead />
                  {unstaged.length === 0 && <div className="small muted" style={{ padding: '4px 12px' }}>No rows yet.</div>}
                  {unstaged.map((t) => (
                    <PlanRow key={t.id} task={t} openWork={openWork.filter((p) => p.section_id === section.id)}
                      isAdmin={isAdmin} navigate={navigate} onChanged={onChanged} />
                  ))}
                </div>
              );
            })()}
          </div>
        );
      })}
    </div>
  );
}

function StageRows({ month, stage, rows, openWork, isAdmin, navigate, onChanged, onRenameStage, onRemoveStage }: {
  month: Project; stage: string; rows: Task[]; openWork: Project[];
  isAdmin: boolean; navigate: ReturnType<typeof useNavigate>; onChanged: () => void;
  onRenameStage: () => void; onRemoveStage: () => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="planstage">
      <header className="row" style={{ gap: 6 }}>
        <span className="grow">{stage}</span>
        {isAdmin && (
          <>
            <button className="small" onClick={onRenameStage}>Rename</button>
            <button className="small danger" onClick={onRemoveStage}>Remove</button>
          </>
        )}
      </header>
      <PlanHead />
      {rows.length === 0 && !adding && <div className="small muted" style={{ padding: '4px 12px' }}>No rows yet.</div>}
      {rows.map((t) => (
        <PlanRow key={t.id} task={t} openWork={openWork} isAdmin={isAdmin} navigate={navigate} onChanged={onChanged} />
      ))}
      {isAdmin && !adding && (
        <div style={{ padding: '4px 12px' }}>
          <button className="small" onClick={() => setAdding(true)}>+ Add</button>
        </div>
      )}
      {adding && (
        <NewPlanRow month={month} stage={stage} openWork={openWork}
          onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />
      )}
    </div>
  );
}

// Days late against the plan: after delivery it is actual minus planned, and
// while the row is still open it is how far past the planned delivery it is.
function daysLate(t: Task): number {
  return delayDays(t) || overdueDays(t);
}

// Column labels for the plan rows: without them the date fields are just
// unlabelled inputs, which is what made the plan unreadable.
function PlanHead() {
  return (
    <div className="planhead" aria-hidden="true">
      <span>Work</span>
      <span>Planned start</span>
      <span>Planned delivery</span>
      <span>Actual start</span>
      <span>Actual end</span>
      <span>Status</span>
      <span>Delay</span>
      <span>Notes</span>
    </div>
  );
}

function projectOptions(openWork: Project[]) {
  return openWork.map((p) => <option key={p.id} value={p.id}>{p.name}</option>);
}

function PlanRow({ task, openWork, isAdmin, navigate, onChanged }: {
  task: Task; openWork: Project[]; isAdmin: boolean;
  navigate: ReturnType<typeof useNavigate>; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function update(patch: Partial<Task>) {
    const ns = patch.planned_start !== undefined ? patch.planned_start : task.planned_start;
    const nd = patch.planned_due !== undefined ? patch.planned_due : task.planned_due;
    if (ns && nd && ns > nd) { alert('Planned start cannot be after planned delivery.'); onChanged(); return; }
    setBusy(true);
    await supabase.from('tasks').update(patch).eq('id', task.id);
    setBusy(false);
    onChanged();
  }

  if (!isAdmin) {
    return (
      <div className="planrow">
        <span className="cell" data-label="Work"><button className="small" style={{ border: 'none', padding: 0, fontWeight: 600 }} onClick={() => task.work_project_id && navigate(`/projects/${task.work_project_id}`)}>{task.work_project?.name ?? task.title}</button>
          {task.work_project ? <span className="tiny muted">{task.title}</span> : null}</span>
        <span className="cell small" data-label="Planned start">{fmtDate(task.planned_start)}</span>
        <span className="cell small" data-label="Planned delivery">{fmtDate(task.planned_due)}</span>
        <span className="cell small" data-label="Actual start">{fmtDate(task.actual_start)}</span>
        <span className="cell small" data-label="Actual end">{fmtDate(task.actual_due)}</span>
        <span className="cell" data-label="Status"><TaskStatusBadge status={task.status} /> <LateBadge task={task} /></span>
        <span className="cell small" data-label="Delay">{daysLate(task) > 0 ? `${daysLate(task)}d` : ''}</span>
        <span className="cell small muted" data-label="Notes">{task.notes ?? ''} {projectedFinish(task) ? `· due ${fmtDate(projectedFinish(task))}` : ''}</span>
      </div>
    );
  }

  return (
    <div className="planrow" style={busy ? { opacity: 0.6 } : undefined}>
      <span className="cell" data-label="Work">
        <select value={task.work_project_id ?? ''} onChange={(e) => update({ work_project_id: e.target.value })}>
          <option value="">Choose project…</option>
          {task.work_project_id && !openWork.some((p) => p.id === task.work_project_id) && (
            <option value={task.work_project_id}>{task.work_project?.name ?? '(closed project)'}</option>
          )}
          {projectOptions(openWork)}
        </select>
        <span className="tiny muted">{task.title}</span>
      </span>
      <span className="cell" data-label="Planned start"><input type="date" title="Planned start" aria-label="Planned start" value={task.planned_start ?? ''} onChange={(e) => update({ planned_start: e.target.value || null })} /><span className="tiny muted">{task.planned_start ? fmtDate(task.planned_start) : ''}</span></span>
      <span className="cell" data-label="Planned delivery"><input type="date" title="Planned delivery" aria-label="Planned delivery" value={task.planned_due ?? ''} onChange={(e) => update({ planned_due: e.target.value || null })} /><span className="tiny muted">{task.planned_due ? fmtDate(task.planned_due) : ''}</span></span>
      <span className="cell" data-label="Actual start"><input type="date" title="Actual start" aria-label="Actual start" value={task.actual_start ?? ''} onChange={(e) => update({ actual_start: e.target.value || null })} /><span className="tiny muted">{task.actual_start ? fmtDate(task.actual_start) : ''}</span></span>
      <span className="cell" data-label="Actual end"><input type="date" title="Actual end" aria-label="Actual end" value={task.actual_due ?? ''} onChange={(e) => update({ actual_due: e.target.value || null })} /><span className="tiny muted">{task.actual_due ? fmtDate(task.actual_due) : ''}</span></span>
      <span className="cell" data-label="Status"><TaskStatusBadge status={task.status} /> {isLate(task) && <LateBadge task={task} />}</span>
      <span className="cell small" data-label="Delay">{daysLate(task) > 0 ? `${daysLate(task)}d` : ''}</span>
      <span className="cell row" data-label="Notes" style={{ gap: 4 }}>
        <input value={task.notes ?? ''} placeholder="Notes" onChange={(e) => update({ notes: e.target.value || null })} />
        <button className="small danger" title="Remove row" onClick={async () => {
          if (!confirm('Remove this plan row (the task is deleted)?')) return;
          await supabase.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', task.id);
          onChanged();
        }}>✕</button>
      </span>
    </div>
  );
}

function NewPlanRow({ month, stage, openWork, onClose, onSaved }: {
  month: Project; stage: string; openWork: Project[]; onClose: () => void; onSaved: () => void;
}) {
  const [projectId, setProjectId] = useState('');
  const [pStart, setPStart] = useState('');
  const [pDue, setPDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!projectId) { setError('Choose a work project first. If it does not exist, create it from Projects (manager only).'); return; }
    if (pStart && pDue && pStart > pDue) { setError('Planned start cannot be after planned delivery.'); return; }
    setBusy(true); setError('');
    const proj = openWork.find((p) => p.id === projectId);
    const { error } = await supabase.from('tasks').insert({
      title: `${proj?.name ?? ''} — ${stage}`,
      stage,
      work_project_id: projectId,
      month_project_id: month.id,
      planned_start: pStart || null,
      planned_due: pDue || null,
      status: 'Idea',
    });
    if (error) { setError(error.message); setBusy(false); return; }
    // make sure the work project is linked to this month
    await supabase.from('project_months').upsert({ project_id: projectId, month_project_id: month.id });
    onSaved();
  }

  return (
    <>
      <div className="planrow" style={{ background: 'var(--color-info-bg)' }}>
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">Choose project…</option>
          {projectOptions(openWork)}
        </select>
        <span className="stack"><span className="tiny">Planned start</span>
          <input type="date" title="Planned start" aria-label="Planned start" value={pStart} onChange={(e) => setPStart(e.target.value)} />
          <span className="tiny muted">{pStart ? fmtDate(pStart) : ''}</span>
        </span>
        <span className="stack"><span className="tiny">Planned delivery</span>
          <input type="date" title="Planned delivery" aria-label="Planned delivery" value={pDue} onChange={(e) => setPDue(e.target.value)} />
          <span className="tiny muted">{pDue ? fmtDate(pDue) : ''}</span>
        </span>
        <span />
        <span />
        <span><TaskStatusBadge status="Idea" /></span>
        <span />
        <span className="row" style={{ gap: 4 }}>
          <button className="small primary" disabled={busy} onClick={save}>{busy ? '…' : 'Add'}</button>
          <button className="small" onClick={onClose}>Cancel</button>
        </span>
      </div>
      {error && <div className="small" style={{ color: 'var(--color-danger)', padding: '4px 12px 6px' }}>{error}</div>}
    </>
  );
}

// Small dialog for naming a section or a stage.
function NameModal({ title, label, initial, onClose, onSave }: {
  title: string; label: string; initial: string;
  onClose: () => void; onSave: (v: string) => Promise<string | null>;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const err = await onSave(value);
    setBusy(false);
    if (err) setError(err); else onClose();
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <label>{label}</label>
        <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus placeholder="e.g. Freelance" />
        {error && <div className="error-box">{error}</div>}
        <div className="row mt">
          <button type="button" className="grow" onClick={onClose}>Cancel</button>
          <button className="primary grow" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
