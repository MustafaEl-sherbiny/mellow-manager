import React, { useEffect, useState } from 'react';
import { listProfiles, errMsg } from '../lib/api';
import { EmptyNote } from '../components/ui';
import type { Profile } from '../lib/types';

// Team: read-only for everyone — names, job titles, and Board member
// responsibilities. Account management lives in the manager's Control Panel.
export default function Team({ profile }: { profile: Profile }) {
  const [people, setPeople] = useState<Profile[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listProfiles().then((all) => setPeople(all.filter((p) => p.status === 'active'))).catch((e) => setError(errMsg(e)));
  }, []);

  return (
    <div>
      <h1>Team</h1>
      {error && <div className="error-box">{error}</div>}
      {people.length === 0 && <EmptyNote>No active accounts yet.</EmptyNote>}
      <div className="grid cols2">
        {people.map((p) => (
          <div key={p.id} className="card">
            <div className="row">
              <strong className="grow">{p.name || p.email}</strong>
              {p.job_titles?.name && <span className="badge type">{p.job_titles.name}</span>}
            </div>
            <div className="small muted mt">{p.email}</div>
            {p.responsibilities.length > 0 && (
              <div className="small mt">Responsibilities: {p.responsibilities.join(', ')}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
