import React, { useEffect, useState } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { supabase } from './lib/supabase';
import { getMyProfile } from './lib/api';
import type { Profile } from './lib/types';
import Layout from './components/Layout';
import Login from './screens/Login';
import Home from './screens/Home';
import Projects from './screens/Projects';
import WorkProject from './screens/WorkProject';
import MonthProject from './screens/MonthProject';
import YearPlans from './screens/YearPlans';
import Week from './screens/Week';
import MyWork from './screens/MyWork';
import Overdue from './screens/Overdue';
import Notifications from './screens/Notifications';
import Team from './screens/Team';
import ControlPanel from './screens/ControlPanel';

type Gate =
  | { kind: 'loading' }
  | { kind: 'anon' }
  | { kind: 'waiting' }
  | { kind: 'rejected' }
  | { kind: 'blocked'; status: string }
  | { kind: 'ready'; profile: Profile };

export default function App() {
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { if (alive) setGate({ kind: 'anon' }); return; }
      const profile = await getMyProfile();
      if (!alive) return;
      if (!profile) { setGate((p) => (p.kind === 'waiting' ? p : { kind: 'waiting' })); return; }
      if (profile.status === 'pending') setGate((p) => (p.kind === 'waiting' ? p : { kind: 'waiting' }));
      else if (profile.status === 'rejected') setGate((p) => (p.kind === 'rejected' ? p : { kind: 'rejected' }));
      else if (profile.status === 'suspended' || profile.status === 'cancelled') setGate((p) => (p.kind === 'blocked' && p.status === profile.status ? p : { kind: 'blocked', status: profile.status }));
      else {
        setGate((p) => (p.kind === 'ready' && p.profile.status === profile.status && p.profile.role === profile.role ? p : { kind: 'ready', profile }));
        supabase.rpc('touch_signin').then(() => undefined);
      }
    }
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => { load(); });
    // Re-check the account status while the app is open (e.g. manager suspends the account)
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(load, 30000);
    return () => { alive = false; sub.subscription.unsubscribe(); document.removeEventListener('visibilitychange', onVisible); clearInterval(timer); };
  }, []);

  if (gate.kind === 'loading') {
    return <div className="authwrap"><div className="brand-big">Mellow</div><div className="muted" style={{ textAlign: 'center' }}>Loading…</div></div>;
  }
  if (gate.kind === 'anon') return <Login />;
  if (gate.kind === 'waiting') {
    return (
      <div className="authwrap">
        <div className="brand-big">Mellow</div>
        <div className="card" style={{ textAlign: 'center' }}>
          <h2>Waiting for approval</h2>
          <p className="muted">Your account was created. The manager will review it and approve it soon. You will get a notification and an email when it is approved.</p>
          <button onClick={() => supabase.auth.signOut()}>Log out</button>
        </div>
      </div>
    );
  }
  if (gate.kind === 'rejected') {
    return (
      <div className="authwrap">
        <div className="brand-big">Mellow</div>
        <div className="card" style={{ textAlign: 'center' }}>
          <h2>Account not approved</h2>
          <p className="muted">The manager did not approve this account. You can ask again with the same email.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="primary" onClick={async () => { await supabase.rpc('request_account_again'); location.reload(); }}>Request approval again</button>
            <button onClick={() => supabase.auth.signOut()}>Log out</button>
          </div>
        </div>
      </div>
    );
  }
  if (gate.kind === 'blocked') {
    return (
      <div className="authwrap">
        <div className="brand-big">Mellow</div>
        <div className="card" style={{ textAlign: 'center' }}>
          <h2>Account {gate.status}</h2>
          <p className="muted">This account is {gate.status}. Contact the manager.</p>
          <button className="primary" onClick={() => supabase.auth.signOut()}>Log out</button>
        </div>
      </div>
    );
  }

  const profile = gate.profile;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout profile={profile} />}>
          <Route path="/" element={<Home profile={profile} />} />
          <Route path="/projects" element={<Projects profile={profile} />} />
          <Route path="/projects/:id" element={<WorkProject profile={profile} />} />
          <Route path="/months/:id" element={<MonthProject profile={profile} />} />
          <Route path="/plans" element={<YearPlans profile={profile} />} />
          <Route path="/week" element={<Week profile={profile} />} />
          <Route path="/my" element={<MyWork profile={profile} />} />
          <Route path="/overdue" element={<Overdue profile={profile} />} />
          <Route path="/notifications" element={<Notifications profile={profile} />} />
          <Route path="/team" element={<Team profile={profile} />} />
          <Route path="/control" element={profile.role === 'admin' ? <ControlPanel profile={profile} /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
