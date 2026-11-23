/** Public home page (index.php): turnout, or the result once published. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Turnout from '../components/Turnout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

export default function Home() {
  useTitle('Home');
  const api = useApi();
  const [d, setD] = useState(null);

  useEffect(() => {
    api('GET', '/api/home').then((r) => r.ok && setD(r.data));
  }, [api]);

  return (
    <Layout nav="public">
      <h1 className="page-title">Committee election</h1>

      {!d && <Loading />}

      {d && d.status === 'open' && (
        <>
          <p className="page-lede">Voting is open. Bring your voter card to the desk, scan the QR code or type the access code printed on it, and cast your ballot.</p>
          <div className="panel" style={{ borderLeft: '3px solid var(--violet)' }}>
            <div className="panel__head">
              <h2>Cast your vote</h2>
              <span className="mono muted">{d.votedCount} of {d.totalVoters} voted · {d.turnout}%</span>
            </div>
            <Turnout pct={d.turnout} style={{ marginBottom: '1.5rem' }} />
            <Link className="btn btn--big" to="/vote">Start voting</Link>
          </div>
        </>
      )}

      {d && d.status === 'closed' && (
        <>
          <p className="page-lede">Voting has closed. Thank you to everyone who took part.</p>
          <div className="panel">
            <h2 className="section-title">The ballot is closed</h2>
            <p className="muted">
              No further votes can be cast.{' '}
              {d.resultsPublic ? 'The count has been published.' : 'Results will be announced by the returning officer.'}
            </p>
            {d.resultsPublic && (
              <div style={{ marginTop: '1.25rem' }}><Link className="btn" to="/results">See the results</Link></div>
            )}
          </div>
        </>
      )}

      {d && d.status !== 'open' && d.status !== 'closed' && (
        <>
          <p className="page-lede">The election has not opened yet. This page will show the ballot once the returning officer starts voting.</p>
          <div className="panel">
            <h2 className="section-title">Voting has not started</h2>
            <p className="muted">Please come back at the announced time.</p>
          </div>
        </>
      )}

      <p style={{ marginTop: '2.5rem' }}>
        <Link className="btn btn--quiet" to="/admin/login">Returning officer sign-in</Link>
      </p>
    </Layout>
  );
}
