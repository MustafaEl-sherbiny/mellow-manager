import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { errMsg } from '../lib/api';
import { fmtDateTime } from '../lib/dates';
import { EmptyNote } from '../components/ui';
import type { Profile, AppNotification } from '../lib/types';

const LABELS: Record<string, string> = {
  task_assigned: 'Task assigned to you',
  task_done: 'Task done',
  task_reopened: 'Task reopened',
  due_tomorrow: 'Due tomorrow',
  due_today: 'Due today',
  task_overdue: 'Task overdue',
  weekly_summary: 'Weekly summary',
  monthly_summary: 'Monthly summary',
  account_result: 'Account result',
  new_account_request: 'New account request',
};

const ACTION_NEEDED = new Set(['new_account_request', 'task_reopened', 'task_assigned', 'due_today', 'task_overdue']);

const CHANNEL_SETTINGS: { key: string; label: string }[] = [
  { key: 'email_task_assigned', label: 'Email me when a task is assigned to me' },
  { key: 'email_task_done', label: 'Email me when a task is done (manager)' },
  { key: 'email_task_reopened', label: 'Email me when one of my tasks is reopened' },
  { key: 'email_due_reminders', label: 'Email me due-tomorrow and due-today reminders' },
  { key: 'email_overdue', label: 'Email me the overdue digest' },
  { key: 'email_summaries', label: 'Email me the weekly and monthly summaries (manager)' },
];

export default function Notifications({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<'all' | 'action' | 'settings'>('all');
  const [notifs, setNotifs] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  async function load() {
    try {
      const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100);
      setNotifs((data ?? []) as AppNotification[]);
      const s = (profile.settings as { notifications?: Record<string, boolean> })?.notifications ?? {};
      setSettings(Object.fromEntries(CHANNEL_SETTINGS.map((c) => [c.key, s[c.key] !== false])));
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => {
    load();
    const ch = supabase.channel('notif-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  async function markRead(n: AppNotification) {
    if (n.read_at) return;
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
    load();
  }

  async function saveSetting(key: string, val: boolean) {
    const next = { ...settings, [key]: val };
    setSettings(next);
    await supabase.from('profiles').update({ settings: { ...(profile.settings as object), notifications: next } }).eq('id', profile.id);
  }

  const shown = tab === 'action' ? notifs.filter((n) => ACTION_NEEDED.has(n.type) && !n.read_at) : notifs;

  return (
    <div>
      <h1>Notifications</h1>
      {error && <div className="error-box">{error}</div>}
      <div className="row mb">
        <button className={tab === 'all' ? 'primary small' : 'small'} onClick={() => setTab('all')}>All</button>
        <button className={tab === 'action' ? 'primary small' : 'small'} onClick={() => setTab('action')}>Needs action</button>
        <button className={tab === 'settings' ? 'primary small' : 'small'} onClick={() => setTab('settings')}>Settings</button>
      </div>

      {tab === 'settings' ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Email channels</h2>
          <p className="small muted">In-app notifications are always on. Choose which ones also reach your email.</p>
          {CHANNEL_SETTINGS.map((c) => (
            <label key={c.key} className="row" style={{ fontWeight: 400, margin: '8px 0' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={!!settings[c.key]} onChange={(e) => saveSetting(c.key, e.target.checked)} />
              {c.label}
            </label>
          ))}
        </div>
      ) : shown.length === 0 ? <EmptyNote>No notifications.</EmptyNote> : (
        <div className="card">
          {shown.map((n) => (
            <div key={n.id} className={`notif ${n.read_at ? 'read' : 'unread'}`} onClick={() => markRead(n)} style={{ cursor: 'pointer' }}>
              <span className="dot" />
              <div className="grow">
                <div>{LABELS[n.type] ?? n.type}{typeof n.payload?.result === 'string' ? `: ${n.payload.result}` : ''}{typeof n.payload?.title === 'string' ? `: ${n.payload.title}` : ''}</div>
                <div className="small muted">
                  {typeof n.payload?.name === 'string' ? `${n.payload.name} · ` : ''}
                  {typeof n.payload?.email === 'string' ? `${n.payload.email} · ` : ''}
                  {typeof n.payload?.comment === 'string' ? `“${n.payload.comment}” · ` : ''}
                  {fmtDateTime(n.created_at)}
                </div>
              </div>
              {n.type === 'new_account_request' && profile.role === 'admin' && (
                <a href="#/control" className="small">Review</a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
