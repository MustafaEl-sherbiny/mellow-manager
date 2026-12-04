import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { listProfiles, listJobTitles, listResponsibilities, errMsg } from '../lib/api';
import { fmtDateTime } from '../lib/dates';
import { AccountStatusBadge, EmptyNote, Modal } from '../components/ui';
import type { Profile, JobTitle, Responsibility, Role } from '../lib/types';

// Control Panel: manager only. One place for everything the manager controls:
// Accounts, Titles, Responsibilities, Company settings.
export default function ControlPanel({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<'accounts' | 'titles' | 'resp' | 'company' | 'email'>('accounts');
  return (
    <div>
      <h1>Control Panel</h1>
      <div className="row mb">
        <button className={tab === 'accounts' ? 'primary small' : 'small'} onClick={() => setTab('accounts')}>Accounts</button>
        <button className={tab === 'titles' ? 'primary small' : 'small'} onClick={() => setTab('titles')}>Titles</button>
        <button className={tab === 'resp' ? 'primary small' : 'small'} onClick={() => setTab('resp')}>Responsibilities</button>
        <button className={tab === 'company' ? 'primary small' : 'small'} onClick={() => setTab('company')}>Company settings</button>
        <button className={tab === 'email' ? 'primary small' : 'small'} onClick={() => setTab('email')}>Email log</button>
      </div>
      {tab === 'accounts' && <Accounts />}
      {tab === 'titles' && <Titles />}
      {tab === 'resp' && <Resp />}
      {tab === 'company' && <Company />}
      {tab === 'email' && <EmailLog />}
    </div>
  );
}

function Accounts() {
  const [people, setPeople] = useState<Profile[]>([]);
  const [titles, setTitles] = useState<JobTitle[]>([]);
  const [respList, setRespList] = useState<Responsibility[]>([]);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const [p, t, r] = await Promise.all([listProfiles(), listJobTitles(), listResponsibilities()]);
      setPeople(p); setTitles(t); setRespList(r);
    } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { load(); }, []);

  async function setStatus(id: string, status: string) {
    const { error } = await supabase.from('profiles').update({ status }).eq('id', id);
    if (error) alert(error.message);
    load();
  }
  async function setRole(id: string, role: Role) {
    await supabase.from('profiles').update({ role }).eq('id', id);
    load();
  }

  return (
    <div>
      {error && <div className="error-box">{error}</div>}
      <div className="card tablewrap">
        <table className="data">
          <thead><tr><th>Name</th><th>Email</th><th>Job title</th><th>Role</th><th>Status</th><th>Last login</th><th></th></tr></thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td data-label="Name">{p.name || '—'}</td>
                <td data-label="Email">{p.email}</td>
                <td data-label="Job title">
                  {p.job_titles?.name ?? '—'}
                  {p.responsibilities.length > 0 && <div className="small muted">{p.responsibilities.join(', ')}</div>}
                </td>
                <td data-label="Role">
                  <select style={{ width: 'auto' }} value={p.role} onChange={(e) => setRole(p.id, e.target.value as Role)}>
                    <option value="member">member</option><option value="admin">admin</option>
                  </select>
                </td>
                <td data-label="Status"><AccountStatusBadge status={p.status} /></td>
                <td data-label="Last login" className="small">{p.last_sign_in_at ? fmtDateTime(p.last_sign_in_at) : 'never'}</td>
                <td>
                  <div className="row" style={{ gap: 4 }}>
                    {p.status === 'pending' && <>
                      <button className="primary small" onClick={() => setStatus(p.id, 'active')}>Approve</button>
                      <button className="danger small" onClick={() => setStatus(p.id, 'rejected')}>Reject</button>
                    </>}
                    {p.status === 'active' && <button className="small" onClick={() => setStatus(p.id, 'suspended')}>Suspend</button>}
                    {(p.status === 'suspended' || p.status === 'cancelled') && <button className="small" onClick={() => setStatus(p.id, 'active')}>Reactivate</button>}
                    {p.status !== 'cancelled' && <button className="danger small" onClick={() => { if (confirm('Cancel this account?')) setStatus(p.id, 'cancelled'); }}>Cancel account</button>}
                    <button className="small" onClick={() => setEdit(p)}>Edit</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <EditAccount profile={edit} titles={titles} respList={respList} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function EditAccount({ profile, titles, respList, onClose, onSaved }: {
  profile: Profile; titles: JobTitle[]; respList: Responsibility[]; onClose: () => void; onSaved: () => void;
}) {
  const [titleId, setTitleId] = useState(profile.job_title_id ?? '');
  const [resp, setResp] = useState<string[]>(profile.responsibilities);
  const isBoard = titles.find((t) => t.id === titleId)?.name === 'Board member';
  return (
    <Modal title={`Edit ${profile.name || profile.email}`} onClose={onClose}>
      <label>Job title</label>
      <select value={titleId} onChange={(e) => setTitleId(e.target.value)}>
        {titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {isBoard && (
        <>
          <label>Responsibilities</label>
          {respList.map((r) => (
            <label key={r.id} className="row" style={{ fontWeight: 400, margin: '4px 0' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={resp.includes(r.name)}
                onChange={(e) => setResp(e.target.checked ? [...resp, r.name] : resp.filter((x) => x !== r.name))} />
              {r.name}
            </label>
          ))}
        </>
      )}
      <button className="primary mt" style={{ width: '100%' }} onClick={async () => {
        await supabase.from('profiles').update({
          job_title_id: titleId || null,
          responsibilities: isBoard ? resp : [],
        }).eq('id', profile.id);
        onSaved();
      }}>Save</button>
    </Modal>
  );
}

function Titles() {
  const [titles, setTitles] = useState<JobTitle[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  async function load() { setTitles(await listJobTitles()); }
  useEffect(() => { load(); }, []);
  return (
    <div className="card">
      {error && <div className="error-box">{error}</div>}
      <div className="row mb">
        <input className="grow" placeholder="New job title" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary" onClick={async () => {
          setError('');
          const { error } = await supabase.from('job_titles').insert({ name: name.trim() });
          if (error) setError(error.message); else { setName(''); load(); }
        }}>Add title</button>
      </div>
      {titles.map((t) => (
        <div key={t.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}>
          <strong className="grow">{t.name}</strong>
          <button className="small" onClick={async () => {
            const n = prompt('Rename title', t.name);
            if (!n) return;
            const { error } = await supabase.from('job_titles').update({ name: n.trim() }).eq('id', t.id);
            if (error) alert(error.message); else load();
          }}>Rename</button>
          <button className="danger small" onClick={async () => {
            if (!confirm(`Delete "${t.name}"? Only possible if no account uses it.`)) return;
            const { error } = await supabase.from('job_titles').update({ deleted_at: new Date().toISOString() }).eq('id', t.id);
            if (error) alert(error.message); else load();
          }}>Delete</button>
        </div>
      ))}
    </div>
  );
}

function Resp() {
  const [items, setItems] = useState<Responsibility[]>([]);
  const [name, setName] = useState('');
  async function load() { setItems(await listResponsibilities()); }
  useEffect(() => { load(); }, []);
  return (
    <div className="card">
      <div className="row mb">
        <input className="grow" placeholder="New responsibility" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary" onClick={async () => {
          await supabase.from('responsibilities').insert({ name: name.trim() });
          setName(''); load();
        }}>Add</button>
      </div>
      {items.map((r) => (
        <div key={r.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}>
          <strong className="grow">{r.name}</strong>
          <button className="small" onClick={async () => {
            const n = prompt('Rename responsibility', r.name);
            if (!n) return;
            await supabase.from('responsibilities').update({ name: n.trim() }).eq('id', r.id);
            load();
          }}>Rename</button>
          <button className="danger small" onClick={async () => {
            if (!confirm(`Delete "${r.name}"?`)) return;
            await supabase.from('responsibilities').update({ deleted_at: new Date().toISOString() }).eq('id', r.id);
            load();
          }}>Delete</button>
        </div>
      ))}
    </div>
  );
}

function Company() {
  const [weekStart, setWeekStart] = useState(6);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    supabase.from('company_settings').select('week_start').eq('id', 1).single()
      .then(({ data }) => { if (data) setWeekStart(data.week_start); });
  }, []);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (
    <div className="card">
      <label>Week starts on</label>
      <select style={{ width: 'auto' }} value={weekStart} onChange={(e) => setWeekStart(Number(e.target.value))}>
        {DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
      </select>
      <button className="primary mt" onClick={async () => {
        await supabase.from('company_settings').update({ week_start: weekStart, updated_at: new Date().toISOString() }).eq('id', 1);
        setSaved(true); setTimeout(() => setSaved(false), 2000);
      }}>Save</button>
      {saved && <span className="ok-box" style={{ marginLeft: 10 }}>Saved</span>}
    </div>
  );
}

function EmailLog() {
  const [rows, setRows] = useState<{ id: number; to_email: string; subject: string; kind: string; status: string; error: string | null; created_at: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    supabase.from('email_outbox').select('*').order('created_at', { ascending: false }).limit(100)
      .then(({ data, error }) => { if (error) setError(error.message); else setRows(data ?? []); });
  }, []);
  return (
    <div className="card">
      <p className="small muted">The email send log, including failures. Sending starts once the company sending address is set up.</p>
      {error && <div className="error-box">{error}</div>}
      {rows.length === 0 ? <EmptyNote>No emails yet.</EmptyNote> : (
        <div className="tablewrap">
          <table className="data">
            <thead><tr><th>To</th><th>Subject</th><th>Kind</th><th>Status</th><th>When</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="To">{r.to_email}</td>
                  <td data-label="Subject">{r.subject}{r.error ? <div className="small" style={{ color: 'var(--color-danger)' }}>{r.error}</div> : null}</td>
                  <td data-label="Kind">{r.kind}</td>
                  <td data-label="Status"><span className={`badge ${r.status === 'sent' ? 'done' : r.status === 'failed' ? 'late' : 'pending'}`}>{r.status}</span></td>
                  <td data-label="When" className="small">{fmtDateTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
