import React from 'react';
import type { Task, TaskStatus, ProjectStatus, AccountStatus } from '../lib/types';
import { delayDays, isLate, overdueDays, projectedFinish } from '../lib/api';
import { fmtDate, dayDiff, cairoToday } from '../lib/dates';

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const cls = status === 'In progress' ? 'progress' : status.toLowerCase();
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const cls = status.toLowerCase().replace(' ', '');
  return <span className={`badge ${cls === 'inprogress' ? 'progress' : cls}`}>{status}</span>;
}

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const cls = status === 'cancelled' ? 'cancelledacct' : status;
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function LateBadge({ task }: { task: Task }) {
  if (!isLate(task)) return null;
  return <span className="badge late">{overdueDays(task)}d overdue</span>;
}

export function Progress({ done, total, pct }: { done: number; total: number; pct: number }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      <div className="progressbar grow"><div style={{ width: `${pct}%` }} /></div>
      <span className="small muted">{done}/{total}</span>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={wide ? { maxWidth: 720 } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <h2 className="grow">{title}</h2>
          <button className="small" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function TaskDates({ task }: { task: Task }) {
  return (
    <span className="small muted">
      {fmtDate(task.planned_start)} → {fmtDate(task.planned_due)}
      {task.actual_due ? ` · delivered ${fmtDate(task.actual_due)}` : ''}
      {delayDays(task) > 0 ? ` · delay ${delayDays(task)}d` : ''}
    </span>
  );
}

export function TaskRow({ task, onOpen, action }: { task: Task; onOpen?: () => void; action?: React.ReactNode }) {
  return (
    <div className="card taskcard mb" style={{ padding: 12 }}>
      <div className="body">
        <div className="row">
          <button className="small" style={{ border: 'none', padding: 0, fontWeight: 700, textAlign: 'left' }} onClick={onOpen}>
            {task.title}
          </button>
          <TaskStatusBadge status={task.status} />
          <LateBadge task={task} />
          {task.priority !== 'Medium' && <span className="badge neutral">{task.priority}</span>}
        </div>
        <div className="small muted mt">
          {task.work_project ? <span>{task.work_project.name} · </span> : null}
          {task.assignee ? <span>{task.assignee.name} · </span> : <span>Unassigned · </span>}
          <TaskDates task={task} />
        </div>
        {task.notes ? <div className="small mt">{task.notes}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <div className="muted small" style={{ padding: '14px 0' }}>{children}</div>;
}

export function sortOverdueFirst(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const la = isLate(a) ? 0 : 1;
    const lb = isLate(b) ? 0 : 1;
    if (la !== lb) return la - lb;
    const da = a.planned_due ?? '9999';
    const db = b.planned_due ?? '9999';
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

export function daysUntilLabel(task: Task): string {
  const pf = projectedFinish(task);
  if (!pf) return 'no date';
  const diff = dayDiff(pf, cairoToday());
  if (diff < 0) return `${-diff}d overdue`;
  if (diff === 0) return 'today';
  return `in ${diff}d`;
}
