/** Public home page (index.php). Shows the stage of the election — no live counts. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

/** A ballot paper going into a ballot box. */
function BallotArt() {
  return (
    <svg viewBox="0 0 320 300" role="img" aria-label="A ballot paper going into a ballot box">
      <rect x="40" y="128" width="240" height="150" rx="18" fill="#161a3a" />
      <rect x="40" y="128" width="240" height="40" rx="18" fill="#22285a" />
      <rect x="100" y="140" width="120" height="12" rx="6" fill="#0d1030" />
      <g transform="rotate(-6 160 90)">
        <rect x="112" y="24" width="96" height="128" rx="8" fill="#fff" stroke="#dde1ec" strokeWidth="2" />
        <rect x="128" y="46" width="44" height="8" rx="4" fill="#dde1ec" />
        <rect x="128" y="72" width="64" height="8" rx="4" fill="#dde1ec" />
        <rect x="128" y="98" width="52" height="8" rx="4" fill="#dde1ec" />
        <rect x="178" y="92" width="22" height="22" rx="5" fill="#5b2a86" />
        <path d="M183 103l4 4 8-9" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <rect x="100" y="140" width="120" height="6" rx="3" fill="#0d1030" />
      <circle cx="160" cy="222" r="26" fill="none" stroke="#5b2a86" strokeWidth="5" />
      <path d="M148 222l8 8 15-17" stroke="#7b3fb5" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Home() {
  useTitle('Home');
  const api = useApi();
  const [d, setD] = useState(null);

  useEffect(() => {
    api('GET', '/api/home').then((r) => r.ok && setD(r.data));
  }, [api]);

  if (!d) return <Layout nav="public"><Loading /></Layout>;

  return (
    <Layout nav="public">
      {d.status === 'open' && (
        <>
          <section className="hero">
            <div>
              <h1 className="hero__title">Voting is open</h1>
              <p className="hero__lede">Bring your voter card to the desk. It takes about a minute, and nobody can see who you choose.</p>
              <Link className="btn btn--big" to="/vote">Start voting</Link>
            </div>
            <div className="hero__art"><BallotArt /></div>
          </section>
          <ol className="steps" aria-label="How voting works">
            <li><span className="steps__n">1</span><div><h3>Scan your card</h3><p>Hold the QR code to the camera, or type the code printed under it.</p></div></li>
            <li><span className="steps__n">2</span><div><h3>Mark your choice</h3><p>Tap the candidates you want. You can change your mind until you cast.</p></div></li>
            <li><span className="steps__n">3</span><div><h3>Cast your vote</h3><p>You hear a chime when your vote is in. Hand the device back.</p></div></li>
          </ol>
        </>
      )}

      {d.status === 'closed' && (
        <section className="hero">
          <div>
            <h1 className="hero__title">Voting has closed</h1>
            <p className="hero__lede">
              Thank you to everyone who took part.{' '}
              {d.resultsPublic ? 'The count has been published.' : 'Results will be announced by the returning officer.'}
            </p>
            {d.resultsPublic && <Link className="btn btn--big" to="/results">See the results</Link>}
          </div>
          <div className="hero__art"><BallotArt /></div>
        </section>
      )}

      {d.status !== 'open' && d.status !== 'closed' && (
        <section className="hero">
          <div>
            <h1 className="hero__title">Voting has not started</h1>
            <p className="hero__lede">The returning officer will open the ballot at the announced time. Please come back then.</p>
          </div>
          <div className="hero__art"><BallotArt /></div>
        </section>
      )}

      <p className="officer-link">
        <Link className="btn btn--quiet" to="/admin/login">Returning officer sign-in</Link>
      </p>
    </Layout>
  );
}
