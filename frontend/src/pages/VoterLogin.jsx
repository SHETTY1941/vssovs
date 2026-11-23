/** Sign in to vote (voterlogin.php): scan the card or type the access code. */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Turnout from '../components/Turnout.jsx';
import Loading from '../components/Loading.jsx';
import QrScanner from '../components/QrScanner.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

export default function VoterLogin() {
  useTitle('Sign in to vote');
  const api = useApi();
  const location = useLocation();
  const [d, setD] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    setError('');
    api('GET', '/api/vote/signin').then((r) => { if (r.ok && !r.redirected) setD(r.data); });
  }, [api, location.key]);

  async function submit(value) {
    setBusy(true);
    const r = await api('POST', '/api/vote/signin', { code: value });
    setBusy(false);
    if (r.redirected || r.fatal) return;
    if (r.status === 409 && r.data.status) { setD((x) => ({ ...x, status: r.data.status })); return; }
    setError(r.data.error || '');
    setCode('');
    if (inputRef.current) inputRef.current.focus();
  }

  const status = d ? d.status : null;

  return (
    <Layout nav="public">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        {!d && <Loading />}

        {d && status !== 'open' && (
          <>
            <h1 className="page-title">{status === 'closed' ? 'Voting has closed' : 'Voting has not opened'}</h1>
            <p className="page-lede">
              {status === 'closed'
                ? 'The ballot box is sealed. No further votes can be cast.'
                : 'The returning officer has not opened the ballot yet. Please wait to be called.'}
            </p>
            <Link className="btn btn--quiet" to="/">Back to the home page</Link>
          </>
        )}

        {d && status === 'open' && (
          <>
            <h1 className="page-title">Sign in to vote</h1>
            <p className="page-lede">Scan the QR code on your voter card, or type the access code printed beneath it.</p>

            {error && <Notice type="error">{error}</Notice>}

            <div className="signin">
              <form onSubmit={(e) => { e.preventDefault(); submit(code); }}>
                <div className="field">
                  <label htmlFor="code">Access code</label>
                  <input ref={inputRef} type="text" id="code" className="code-input" required autoFocus maxLength={14}
                    autoComplete="off" autoCapitalize="characters" spellCheck="false" placeholder="XXXXXXXXXX"
                    value={code} onChange={(e) => setCode(e.target.value)} />
                </div>
                <button type="submit" className="btn btn--block btn--big" style={{ marginTop: '1.25rem' }} disabled={busy}>Continue</button>
              </form>

              <div className="divider">or</div>

              <QrScanner onCode={(text) => { setCode(text); submit(text); }} />
            </div>

            <div className="panel" style={{ marginTop: '1.5rem' }}>
              <div className="stat__label">Turnout so far</div>
              <div className="stat__value">{d.votedCount} <span className="muted" style={{ fontSize: '1rem' }}>of {d.totalVoters}</span></div>
              <Turnout pct={d.turnout} />
            </div>

            <p style={{ marginTop: '1.5rem' }}><Link to="/">Back to the home page</Link></p>
          </>
        )}
      </div>
    </Layout>
  );
}
