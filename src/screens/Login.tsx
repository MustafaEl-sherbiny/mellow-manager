import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { listJobTitles, listResponsibilities, errMsg } from '../lib/api';
import type { JobTitle, Responsibility } from '../lib/types';
import logo from '../assets/mellow-logo.svg';

type Mode = 'login' | 'create';
type Step = 'form' | 'sent';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listJobTitles().then(setTitles);
    listResponsibilities().then(setRespList);
    // Expired or already-used sign-in links come back with an error in the URL hash
    const h = window.location.hash;
    if (h.includes('error=')) {
      const desc = new URLSearchParams(h.slice(1)).get('error_description') || '';
      setError(
        /expired|invalid|used/i.test(desc)
          ? 'This sign-in link has expired or was already used. Request a new one below.'
          : 'This sign-in link did not work. Request a new one below.'
      );
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const isBoard = titles.find((t) => t.id === titleId)?.name === 'Board member';

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'create') {
      if (!name.trim()) return setError('Please enter your name.');
      if (!titleId) return setError('Please choose your job title.');
      if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) return setError('The two email addresses do not match.');
    }
    setBusy(true);
    try {
      const redirectTo = window.location.origin + import.meta.env.BASE_URL;
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: mode === 'create'
          ? { shouldCreateUser: true, emailRedirectTo: redirectTo, data: { name: name.trim(), job_title_id: titleId, responsibilities: isBoard ? resp : [] } }
          : { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
      if (error) throw error;
      setStep('sent');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="authwrap">
      <img src={logo} alt="Mellow" className="brand-logo" />
      <div className="card">
        {step === 'form' ? (
          <>
            <div className="row mb">
              <button className={mode === 'login' ? 'primary grow' : 'grow'} onClick={() => setMode('login')}>Log in</button>
              <button className={mode === 'create' ? 'primary grow' : 'grow'} onClick={() => setMode('create')}>Create account</button>
            </div>
            <form onSubmit={sendLink}>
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
                {busy ? 'Sending…' : mode === 'create' ? 'Create account' : 'Send login link'}
              </button>
            </form>
            {mode === 'login' && <CodeForm email={email} onError={setError} />}
          </>
        ) : (
          <div>
            <p className="muted small">
              We sent a sign-in link and a code to <strong>{email.trim()}</strong>. Open the link from your
              email, or type the code below. No password needed.
            </p>
            {error && <div className="error-box">{error}</div>}
            <CodeForm email={email} onError={setError} />
            <button type="button" className="mt" style={{ width: '100%' }} onClick={() => setStep('form')}>Back</button>
          </div>
        )}
      </div>
    </div>
  );
}

// Sign in with the 6-digit code from the sign-in email. Needed because a
// one-time link dies if anything fetches it first (WhatsApp link previews do),
// and the brief allows a link or a code.
function CodeForm({ email, onError }: { email: string; onError: (m: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    onError('');
    const token = code.replace(/\D/g, '');
    if (!email.trim()) return onError('Type your email first.');
    if (token.length < 6) return onError('Type the code from the sign-in email.');
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'email' });
    setBusy(false);
    if (error) {
      onError(/expired|invalid|token/i.test(error.message)
        ? 'That code is wrong or has expired. Ask the manager for a new one.'
        : error.message);
    }
  }

  return (
    <form onSubmit={submit} className="mt">
      <label>Or type the code from the sign-in email</label>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
      />
      <button className="mt" style={{ width: '100%' }} disabled={busy}>
        {busy ? 'Checking…' : 'Sign in with code'}
      </button>
    </form>
  );
}
