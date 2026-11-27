/**
 * Sign in to vote (voterlogin.php): scan the card or type the access code.
 * On a device that is not a voting desk, it offers the officer the desk
 * unlock instead — voters cannot vote from their own phones.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import QrScanner from '../components/QrScanner.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { request } from '../services/api.js';
import { enterFullscreen, exitFullscreen } from '../services/fullscreen.js';

/** Shown on any device that has not been unlocked as a voting desk. */
function DeskUnlock({ onUnlocked }) {
  const { setFsUnavailable } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function unlock(value) {
    const going = enterFullscreen(); // has to start inside the click
    setBusy(true);
    let r;
    try { r = await request('POST', '/api/desk/unlock', { code: value }); } catch { r = { ok: false, data: {} }; }
    setBusy(false);
    setCode('');
    if (!r.ok) {
      exitFullscreen();
      setError(r.data.error || 'The desk could not be unlocked. Try again.');
      return;
    }
    if (!(await going)) setFsUnavailable(true);
    onUnlocked();
  }

  return (
    <>
      <h1 className="page-title">This screen is for the voting desk</h1>
      <p className="page-lede">Votes can only be cast on the official voting device at the polling desk. Please go to the desk to vote.</p>
      <div className="signin desk-unlock">
        <h2>Returning officer: unlock this device</h2>
        <p className="muted">Enter or scan the desk code. The device switches to full screen and becomes a voting desk.</p>
        {error && <Notice type="error">{error}</Notice>}
        <form onSubmit={(e) => { e.preventDefault(); unlock(code); }}>
          <div className="field">
            <label htmlFor="deskCodeInput">Desk code</label>
            <input id="deskCodeInput" type="password" className="code-input" required autoComplete="off"
              value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <button type="submit" className="btn btn--block btn--big" style={{ marginTop: '1rem' }} disabled={busy}>Unlock this desk</button>
        </form>
        <div className="divider">or</div>
        <QrScanner onCode={(text) => unlock(text)} />
      </div>
    </>
  );
}

export default function VoterLogin() {
  useTitle('Sign in to vote');
  const api = useApi();
  const location = useLocation();
  const { refreshMeta } = useApp();
  const [d, setD] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    setError('');
    api('GET', '/api/vote/signin').then((r) => { if (r.ok && !r.redirected) setD(r.data); });
  }, [api, location.key, reload]);

  /* A quiet desk keeps its session alive between voters. */
  useEffect(() => {
    if (!d || !d.desk) return undefined;
    const t = setInterval(() => { request('GET', '/api/desk').catch(() => {}); }, 4 * 60 * 1000);
    return () => clearInterval(t);
  }, [d]);

  async function submit(value) {
    setBusy(true);
    const r = await api('POST', '/api/vote/signin', { code: value });
    setBusy(false);
    if (r.data && r.data.deskEnded) { exitFullscreen(); refreshMeta(); return; }
    if (r.redirected || r.fatal) return;
    if (r.status === 409 && r.data.status) { setD((x) => ({ ...x, status: r.data.status })); return; }
    setError(r.data.error || '');
    setCode('');
    if (inputRef.current) inputRef.current.focus();
  }

  const status = d ? d.status : null;
  const needsDesk = d && d.deskRequired && !d.desk;

  return (
    <Layout nav="public">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        {!d && <Loading />}

        {needsDesk && <DeskUnlock onUnlocked={() => { refreshMeta(); setReload((n) => n + 1); }} />}

        {d && !needsDesk && status !== 'open' && (
          <>
            <h1 className="page-title">{status === 'closed' ? 'Voting has closed' : 'Voting has not opened'}</h1>
            <p className="page-lede">
              {status === 'closed'
                ? 'The ballot box is sealed. No further votes can be cast.'
                : 'The returning officer has not opened the ballot yet. Please wait to be called.'}
            </p>
            {d.desk
              ? <DeskExit onSubmit={submit} busy={busy} />
              : <Link className="btn btn--quiet" to="/">Back to the home page</Link>}
          </>
        )}

        {d && !needsDesk && status === 'open' && (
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

            {!d.desk && <p style={{ marginTop: '1.5rem' }}><Link to="/">Back to the home page</Link></p>}
          </>
        )}
      </div>
    </Layout>
  );
}

/** When voting is not open, the officer can still end the desk with the desk code. */
function DeskExit({ onSubmit, busy }) {
  const [code, setCode] = useState('');
  return (
    <form className="signin" onSubmit={(e) => { e.preventDefault(); onSubmit(code); setCode(''); }}>
      <div className="field">
        <label htmlFor="endDesk">Officer: desk code to end this desk</label>
        <input id="endDesk" type="password" className="code-input" required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <button type="submit" className="btn btn--quiet btn--block" style={{ marginTop: '1rem' }} disabled={busy}>End the voting desk</button>
    </form>
  );
}
