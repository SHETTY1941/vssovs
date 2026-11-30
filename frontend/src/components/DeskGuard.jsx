/**
 * Controls on a voting desk.
 *
 * - If the desk leaves full screen (Esc, a reload, the camera permission
 *   pop-up), one tap puts it back. No code is needed: votes are refused on
 *   any device that is not an unlocked desk, so the code adds nothing here.
 * - A small "Officer" button opens the officer's options. Ending the desk
 *   needs the desk code (typed or scanned) and returns to the home page;
 *   a voter half-way through is signed out and nothing is recorded.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { request } from '../services/api.js';
import { enterFullscreen, exitFullscreen, fullscreenSupported, isFullscreen } from '../services/fullscreen.js';
import QrScanner from './QrScanner.jsx';

function OfficerPanel({ onClose }) {
  const { refreshMeta, queueFlashes } = useApp();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function endDesk(value) {
    setBusy(true);
    let r;
    try { r = await request('POST', '/api/desk/end', { code: value }); } catch { r = { ok: false, data: {} }; }
    setBusy(false);
    setCode('');
    if (!r.ok) { setError(r.data.error || 'That did not work. Try again.'); return; }
    exitFullscreen();
    queueFlashes(r.data.flash || []);
    await refreshMeta();
    onClose();
    navigate('/');
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="officerTitle">
      <div className="modal__box">
        <h2 id="officerTitle">Officer</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          End the voting desk and return to the home page. A voter who has not cast their vote yet is signed out and
          nothing is recorded.
        </p>
        {error && <div className="notice notice--error">{error}</div>}
        <form onSubmit={(e) => { e.preventDefault(); endDesk(code); }}>
          <div className="field">
            <label htmlFor="officerDeskCode">Desk code</label>
            <input id="officerDeskCode" type="password" className="code-input" required autoComplete="off" autoFocus
              value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="btn-row" style={{ marginTop: '1rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn--quiet" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn--danger" disabled={busy}>End voting desk</button>
          </div>
        </form>
        <div className="divider">or scan the desk code</div>
        <QrScanner onCode={(text) => endDesk(text)} />
      </div>
    </div>
  );
}

export default function DeskGuard() {
  const { meta, fsUnavailable, setFsUnavailable, t } = useApp();
  const [full, setFull] = useState(isFullscreen());
  const [officerOpen, setOfficerOpen] = useState(false);

  useEffect(() => {
    const on = () => setFull(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);

  if (!meta.desk) return null;

  const paused = !officerOpen && !full && !fsUnavailable && fullscreenSupported();

  async function backToFullScreen() {
    if (!(await enterFullscreen())) setFsUnavailable(true);
  }

  return (
    <>
      <button type="button" className="desk-officer-btn" onClick={() => setOfficerOpen(true)}>Officer</button>
      {officerOpen && <OfficerPanel onClose={() => setOfficerOpen(false)} />}
      {paused && (
        <div className="desk-lock" role="dialog" aria-modal="true" aria-labelledby="deskLockTitle">
          <div className="desk-lock__box" style={{ textAlign: 'center' }}>
            <h1 id="deskLockTitle">{t('The voting screen left full screen')}</h1>
            <p>{t('Tap the button to carry on.')}</p>
            <button type="button" className="btn btn--big btn--block" onClick={backToFullScreen}>{t('Return to full screen')}</button>
            <p style={{ marginTop: '1.25rem', marginBottom: 0 }}>
              <button type="button" className="link-btn" onClick={() => setOfficerOpen(true)}>Officer options</button>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
