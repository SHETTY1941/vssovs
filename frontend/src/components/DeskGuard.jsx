/**
 * When a voting desk leaves full screen (Esc, a swipe, a reload), the screen
 * is covered until the officer enters or scans the desk code. Voters cannot
 * use the desk in the meantime.
 */
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { request } from '../services/api.js';
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen } from '../services/fullscreen.js';
import QrScanner from './QrScanner.jsx';

export default function DeskGuard() {
  const { meta, refreshMeta, fsUnavailable, setFsUnavailable } = useApp();
  const [full, setFull] = useState(isFullscreen());
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const on = () => setFull(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);

  if (!meta.desk || full || fsUnavailable || !fullscreenSupported()) return null;

  async function resume(value) {
    const going = enterFullscreen(); // must start inside the click
    setBusy(true);
    let r;
    try { r = await request('POST', '/api/desk/unlock', { code: value }); } catch { r = { ok: false, data: {} }; }
    setBusy(false);
    setCode('');
    if (!r.ok) {
      exitFullscreen();
      setError(r.data.error || 'The desk could not be resumed. Try again.');
      refreshMeta();
      return;
    }
    setError('');
    if (!(await going)) setFsUnavailable(true);
    refreshMeta();
  }

  return (
    <div className="desk-lock" role="dialog" aria-modal="true" aria-labelledby="deskLockTitle">
      <div className="desk-lock__box">
        <h1 id="deskLockTitle">Voting desk paused</h1>
        <p>This desk left full screen. The returning officer must enter or scan the desk code to continue.</p>
        {error && <div className="notice notice--error">{error}</div>}
        <form onSubmit={(e) => { e.preventDefault(); resume(code); }}>
          <div className="field">
            <label htmlFor="resumeCode">Desk code</label>
            <input id="resumeCode" type="password" className="code-input" autoComplete="off" required
              value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <button type="submit" className="btn btn--big btn--block" style={{ marginTop: '1rem' }} disabled={busy}>Resume the desk</button>
        </form>
        <div className="divider">or</div>
        <QrScanner onCode={(text) => resume(text)} />
      </div>
    </div>
  );
}
