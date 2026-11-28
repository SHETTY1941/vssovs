/** Which election the officer is working on. Every staff page acts on it. */
import { useEffect, useState } from 'react';
import { request } from '../services/api.js';

export default function ElectionSwitcher() {
  const [data, setData] = useState(null);
  useEffect(() => {
    request('GET', '/api/admin/elections').then((r) => r.ok && setData(r.data)).catch(() => {});
  }, []);
  if (!data || data.elections.length < 2) return null;

  async function choose(e) {
    await request('POST', `/api/admin/elections/${e.target.value}/select`, {});
    window.location.reload(); // every page re-reads its data for the new election
  }

  return (
    <div className="election-switch">
      <label htmlFor="workingElection">Election</label>
      <select id="workingElection" value={data.working} onChange={choose}>
        {data.elections.map((e) => (
          <option key={e.id} value={e.id}>{e.name} · {e.mode === 'online' ? 'Online' : 'Local'}</option>
        ))}
      </select>
    </div>
  );
}
