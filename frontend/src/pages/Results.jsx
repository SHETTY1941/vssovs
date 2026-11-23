/** The count (results.php). Private to the officer until published. */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Stat from '../components/Stat.jsx';
import Turnout from '../components/Turnout.jsx';
import Loading from '../components/Loading.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { downloadResultsPDF } from '../services/pdf.js';

export default function Results() {
  useTitle('Results');
  const api = useApi();
  const navigate = useNavigate();
  const { meta, refreshMeta } = useApp();
  const [params] = useSearchParams();
  const limitParam = params.get('limit');
  const [d, setD] = useState(null);
  const [limitInput, setLimitInput] = useState('100');

  const load = useCallback(async () => {
    const qs = limitParam !== null ? `?limit=${encodeURIComponent(limitParam)}` : '';
    const r = await api('GET', `/api/results${qs}`);
    if (r.ok) { setD(r.data); setLimitInput(String(r.data.limit)); }
  }, [api, limitParam]);

  useEffect(() => { load(); }, [load]);

  /* While voting is open, keep the count fresh without a manual reload. */
  useEffect(() => {
    if (!d || d.status !== 'open') return undefined;
    const t = setInterval(() => { load(); refreshMeta(); }, 30000);
    return () => clearInterval(t);
  }, [d, load, refreshMeta]);

  const admin = d ? d.isAdmin : meta.isAdmin;

  return (
    <Layout nav={admin ? 'admin' : 'public'}>
      {!d ? <Loading /> : (
        <>
          <h1 className="page-title">{d.status === 'closed' ? 'Final count' : 'The count so far'}</h1>
          <p className="page-lede">
            {d.status === 'open' && 'Voting is still open, so these figures will keep changing. The page refreshes itself every 30 seconds.'}
            {d.status === 'closed' && 'Voting has closed and the count is final.'}
            {d.status !== 'open' && d.status !== 'closed' && 'The election is in setup mode.'}
          </p>

          <div className="stats">
            <Stat label="Ballots cast" value={d.votedCount} />
            <Stat label="Turnout" value={`${d.turnout}%`}><Turnout pct={d.turnout} /></Stat>
            <Stat label="Marks counted" value={d.totalMarks} />
            <Stat label="Did not vote" value={d.didNotVote} />
          </div>

          <div className="panel">
            <div className="panel__head">
              <h2>Candidates by votes</h2>
              <div className="btn-row no-print">
                {admin && (
                  <button type="button" className="btn btn--quiet" onClick={() => downloadResultsPDF(meta.appName, d)}>
                    Download the declaration (PDF)
                  </button>
                )}
                <button type="button" className="btn btn--quiet" onClick={() => window.print()}>Print</button>
              </div>
            </div>

            {d.rows.length === 0 ? (
              <div className="empty">No candidates have been added yet.</div>
            ) : (
              <>
                <div id="resultsList">
                  {d.rows.map((r) => (
                    <div key={r.voterid} className={`result-row ${r.lead ? 'result-row--lead' : ''}`}>
                      <div className="result-rank">{r.rank}</div>
                      {r.photoUrl ? <img className="result-photo" src={r.photoUrl} alt="" /> : <div className="result-photo" />}
                      <div>
                        <div className="result-name">{r.name}</div>
                        <div className="result-meta">{r.voterid}{r.phone && admin ? ` · ${r.phone}` : ''}</div>
                        <div className="result-bar"><div className="result-bar__fill" style={{ width: `${r.width}%` }} /></div>
                      </div>
                      <div>
                        <div className="result-votes">{r.votes}</div>
                        <div className="result-pct">{r.share}%</div>
                      </div>
                    </div>
                  ))}
                </div>
                {d.tiedAtTop > 1 && (
                  <Notice type="info" style={{ margin: '1.5rem 0 0' }}>
                    {d.tiedAtTop} candidates are tied at the top with {d.topVotes} votes each.
                  </Notice>
                )}
              </>
            )}
          </div>

          {admin && (
            <div className="panel no-print">
              <div className="panel__head"><h2>Show fewer rows</h2></div>
              <form className="btn-row" onSubmit={(e) => { e.preventDefault(); navigate(`/results?limit=${encodeURIComponent(limitInput)}`); }}>
                Top
                <input type="number" aria-label="How many candidates to show" min="1" max="100" style={{ maxWidth: 100 }}
                  value={limitInput} onChange={(e) => setLimitInput(e.target.value)} />
                candidates
                <button type="submit" className="btn btn--quiet">Apply</button>
              </form>
            </div>
          )}
        </>
      )}
    </Layout>
  );
}
