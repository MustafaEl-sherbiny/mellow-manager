import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import wordmark from '../assets/mellow-wordmark.svg';

export default function Layout({ profile }: { profile: Profile }) {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let alive = true;
    supabase.from('notifications').select('id', { count: 'exact', head: true })
      .is('read_at', null)
      .then(({ count }) => { if (alive) setUnread(count ?? 0); });
    const ch = supabase.channel('notif-badge')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
        supabase.from('notifications').select('id', { count: 'exact', head: true })
          .is('read_at', null).then(({ count }) => { if (alive) setUnread(count ?? 0); });
      })
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <div>
      <nav className="nav">
        <div className="nav-inner">
          <NavLink to="/" className="brand">
            <img src={wordmark} alt="Mellow" className="brand-wordmark" />
          </NavLink>
          <NavLink to="/" end className="navlink">Home</NavLink>
          <NavLink to="/projects" className="navlink">Projects</NavLink>
          <NavLink to="/plans" className="navlink">Plan</NavLink>
          <NavLink to="/week" className="navlink">Week</NavLink>
          <NavLink to="/my" className="navlink">My Work</NavLink>
          <NavLink to="/overdue" className="navlink">Overdue</NavLink>
          <NavLink to="/notifications" className="navlink">
            Notifications{unread > 0 ? ` (${unread})` : ''}
          </NavLink>
          <NavLink to="/team" className="navlink">Team</NavLink>
          {profile.role === 'admin' && <NavLink to="/control" className="navlink">Control Panel</NavLink>}
          <span className="spacer" />
          <span className="who">{profile.name || profile.email}</span>
          <button className="small" onClick={signOut}>Log out</button>
        </div>
      </nav>
      <div className="page">
        <Outlet />
      </div>
    </div>
  );
}
