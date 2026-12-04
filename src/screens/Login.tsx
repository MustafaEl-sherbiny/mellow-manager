import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { listJobTitles, listResponsibilities, errMsg } from '../lib/api';
import type { JobTitle, Responsibility } from '../lib/types';

type Mode = 'login' | 'create';
type Step = 'form' | 'code';

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [email2, setEmail2] = useState('');
  const [name, setName] = useState('');
  const [titleId, setTitleId] = useState('');
  const [titles, setTitles] = useState<JobTitle[]>([]);
  const [respList, setRespList] = useState<Responsibility[]>([]);
  const [resp, setResp] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    listJobTitles().then(setTitles);
    listResponsibilities().then(setRespList);
  }, []);

  const isBoard = titles.find((t) => t.id === titleId)?.name === 'Board member';

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setInfo('');
    if (mode === 'create') {
      if (!name.trim()) return setError('Please enter your name.');
      if (!titleId) return setError('Please choose your job title.');
      if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) return setError('The two email addresses do not match.');
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: mode === 'create'
          ? { shouldCreateUser: true, data: { name: name.trim(), job_title_id: titleId, responsibilities: isBoard ? resp : [] } }
          : { shouldCreateUser: false },
      });
      if (error) throw error;
      setInfo('We sent a 6-digit code to your email. Enter it below.');
      setStep('code');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
      if (error) throw error;
      // App picks up the new session and routes onward.
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="authwrap">
      <div className="brand-big">Mellow</div>
      <div className="card">
        {step === 'form' ? (
          <>
            <div className="row mb">
              <button className={mode === 'login' ? 'primary grow' : 'grow'} onClick={() => setMode('login')}>Log in</button>
              <button className={mode === 'create' ? 'primary grow' : 'grow'} onClick={() => setMode('create')}>Create account</button>
            </div>
            <form onSubmit={sendCode}>
              {mode === 'create' && (
                <>
                  <label>Name</label>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
                  <label>Job title</label>
                  <select value={titleId} onChange={(e) => setTitleId(e.target.value)}>
                    <option value="">Choose…</option>
                    {titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  {isBoard && (
                    <>
                      <label>Responsibilities</label>
                      <div className="card" style={{ padding: 10 }}>
                        {respList.map((r) => (
                          <label key={r.id} style={{ margin: 0, fontWeight: 400 }} className="row">
                            <input
                              type="checkbox"
                              style={{ width: 'auto' }}
                              checked={resp.includes(r.name)}
                              onChange={(e) => setResp(e.target.checked ? [...resp, r.name] : resp.filter((x) => x !== r.name))}
                            />
                            {r.name}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
              {mode === 'create' && (
                <>
                  <label>Confirm email</label>
                  <input type="email" value={email2} onChange={(e) => setEmail2(e.target.value)} placeholder="Same email again" required />
                </>
              )}
              {error && <div className="error-box">{error}</div>}
              <button className="primary mt" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Sending…' : mode === 'create' ? 'Create account' : 'Send login code'}
              </button>
            </form>
          </>
        ) : (
          <form onSubmit={verify}>
            <p className="muted small">{info}</p>
            <label>6-digit code</label>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" inputMode="numeric" autoFocus />
            {error && <div className="error-box">{error}</div>}
            <button className="primary mt" style={{ width: '100%' }} disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
            <button type="button" className="mt" style={{ width: '100%' }} onClick={() => { setStep('form'); setCode(''); }}>Back</button>
          </form>
        )}
      </div>
    </div>
  );
}
