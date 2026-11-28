/** The officer's dashboard (admindashboard.php). */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Stat from '../components/Stat.jsx';
import Turnout from '../components/Turnout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { downloadDeskCard } from '../services/pdf.js';

const STATUS_BUTTONS = [
  ['setup', 'Return to setup', 'btn--quiet'],
  ['open', 'Open voting', ''],
  ['closed', 'Close voting', 'btn--quiet'],
];

const CONFIRM = {
  open: 'Open the ballot? Voters will be able to cast votes immediately.',
  closed: 'Close the ballot? No further votes can be cast.',
};

export default function Dashboard() {
  useTitle('Dashboard');
  const api = useApi();
  const { refreshMeta, meta } = useApp();
  const isOfficer = meta.adminRole !== 'assistant'; // assistants see the desk, not the election controls
  const [d, setD] = useState(null);
  const [seats, setSeats] = useState('1');
  const [publish, setPublish] = useState('0');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [desk, setDesk] = useState(null);
  const [deskQr, setDeskQr] = useState('');
  const [deskRequired, setDeskRequired] = useState('1');

  const load = useCallback(async () => {
    const r = await api('GET', '/api/admin/dashboard');
    if (r.ok) {
      setD(r.data);
      setSeats(String(r.data.votesPerVoter));
      setPublish(r.data.resultsPublic === '1' ? '1' : '0');
    }
  }, [api]);

  const loadDesk = useCallback(async () => {
    const r = await api('GET', '/api/admin/desk');
    if (r.ok) { setDesk(r.data); setDeskRequired(r.data.required ? '1' : '0'); }
  }, [api]);

  useEffect(() => { load(); loadDesk(); }, [load, loadDesk]);

  useEffect(() => {
    if (!desk) return;
    import('qrcode').then((m) => (m.default || m).toDataURL(desk.code, { margin: 1, width: 320 })).then(setDeskQr).catch(() => {});
  }, [desk]);

  async function newDeskCode() {
    if (!window.confirm('Issue a new desk code? Every voting desk locks until it is unlocked with the new code, and the old officer card stops working.')) return;
    setBusy(true);
    await api('POST', '/api/admin/desk/regenerate', {});
    setBusy(false);
    loadDesk();
  }

  async function act(url, body) {
    setBusy(true);
    await api('POST', url, body);
    setBusy(false);
    await load();
    refreshMeta();
  }

  function changeStatus(value) {
    if (CONFIRM[value] && !window.confirm(CONFIRM[value])) return;
    act('/api/admin/election/status', { election_status: value });
  }

  async function reset(e) {
    e.preventDefault();
    if (!window.confirm('Delete every vote cast so far? This cannot be undone.')) return;
    await act('/api/admin/election/reset', { confirm: confirmText });
    setConfirmText('');
  }

  return (
    <Layout nav="admin">
      <h1 className="page-title">Dashboard</h1>
      {!d ? <Loading /> : (
        <>
          <p className="page-lede">Signed in as <strong>{d.adminName}</strong>.</p>

          <div className="stats">
            <Stat label="On the roll" value={d.totalVoters} />
            <Stat label="Voted" value={d.votedCount}><Turnout pct={d.turnout} /></Stat>
            <Stat label="Turnout" value={`${d.turnout}%`} />
            <Stat label="Candidates" value={d.candidates} />
            <Stat label="Marks in the box" value={d.ballots} />
          </div>

          {/* ------------------------------------------------ election state */}
          <div className="panel">
            <div className="panel__head">
              <h2>Election control</h2>
              <span className={`pill pill--${d.status}`} style={{ color: 'var(--violet-deep)' }}>{d.statusLabel}</span>
            </div>

            <ol className="stages" aria-label="Election stages">
              {[['setup', 'Setup', 'Build the roll and the ballot'], ['open', 'Voting open', 'Voters cast their ballots'], ['closed', 'Voting closed', 'Count and declare']].map(([key, name, desc], i, all) => {
                const now = all.findIndex(([k]) => k === d.status);
                const cls = i === now ? 'stage stage--now' : i < now ? 'stage stage--done' : 'stage';
                return (
                  <li key={key} className={cls} aria-current={i === now ? 'step' : undefined}>
                    <span className="stage__name">{name}</span>{desc}
                  </li>
                );
              })}
            </ol>

{isOfficer && (<>
            <div className="btn-row" style={{ marginBottom: '1.5rem' }}>
              {STATUS_BUTTONS.filter(([v]) => v !== d.status).map(([value, label, cls]) => (
                <button key={value} type="button" className={`btn ${cls}`} disabled={busy} onClick={() => changeStatus(value)}>
                  {label}
                </button>
              ))}
            </div>

            <div className="field-grid">
              <form onSubmit={(e) => { e.preventDefault(); act('/api/admin/election/seats', { votes_per_voter: seats }); }}>
                <div className="field">
                  <label htmlFor="votes_per_voter">Choices per voter</label>
                  <input type="number" id="votes_per_voter" min="1" max="20" value={seats} onChange={(e) => setSeats(e.target.value)} />
                  <span className="hint">Set to 1 for a single seat, or higher to elect a panel.</span>
                </div>
                <button type="submit" className="btn btn--quiet" style={{ marginTop: '.6rem' }} disabled={busy}>Save</button>
              </form>

              <form onSubmit={(e) => { e.preventDefault(); act('/api/admin/election/publish', { results_public: publish }); }}>
                <div className="field">
                  <label htmlFor="results_public">Public results page</label>
                  <select id="results_public" value={publish} onChange={(e) => setPublish(e.target.value)}>
                    <option value="0">Officers only</option>
                    <option value="1">Anyone can view</option>
                  </select>
                  <span className="hint">Keep this on “officers only” until the count is declared.</span>
                </div>
                <button type="submit" className="btn btn--quiet" style={{ marginTop: '.6rem' }} disabled={busy}>Save</button>
              </form>
            </div>
</>)}
          </div>

          {/* -------------------------------------------------- voting desk */}
          {desk && (
            <div className="panel">
              <div className="panel__head"><h2>Voting desk</h2></div>
              <div className="desk-card">
                {deskQr ? <img src={deskQr} alt="Desk code as a QR code" /> : <div />}
                <div>
                  <span className="stat__label">Desk code</span>
                  <div className="desk-code" id="deskCode">{desk.code}</div>
                  <p className="muted" style={{ fontSize: '.95rem' }}>
                    On the voting device, choose <strong>Start voting</strong> and enter or scan this code. The device
                    goes full screen and becomes the only place votes can be cast. Show the code again at the desk’s
                    sign-in screen to turn it back into a normal device.
                  </p>
                  <div className="btn-row">
                    <button type="button" className="btn btn--quiet" onClick={() => downloadDeskCard(meta.appName, desk.code)}>Download officer desk card (PDF)</button>
{isOfficer && (<>
                    <button type="button" className="btn btn--quiet" onClick={newDeskCode} disabled={busy}>Issue a new desk code</button>
</>)}
                  </div>
                </div>
              </div>
{isOfficer && (<>
              <form className="btn-row" style={{ marginTop: '1.25rem' }}
                onSubmit={async (e) => { e.preventDefault(); await act('/api/admin/desk/required', { required: deskRequired }); loadDesk(); }}>
                <div className="field" style={{ maxWidth: 360 }}>
                  <label htmlFor="deskRequired">Where votes can be cast</label>
                  <select id="deskRequired" value={deskRequired} onChange={(e) => setDeskRequired(e.target.value)}>
                    <option value="1">Only on unlocked voting desks</option>
                    <option value="0">Any device (for testing only)</option>
                  </select>
                </div>
                <button type="submit" className="btn btn--quiet" style={{ alignSelf: 'flex-end' }} disabled={busy}>Save</button>
              </form>
</>)}
            </div>
          )}

          {/* ----------------------------------------------------- shortcuts */}
          <h2 className="section-title">Run the election</h2>
          <div className="cards">
            <div className="card">
              <span className="card__step" aria-label="Step 1">1</span>
              <h2>Electoral roll</h2>
              <p>Add voters one at a time or import a CSV, and issue each of them an access code.</p>
              <Link to="/admin/voters" className="btn btn--quiet">Manage voters</Link>
            </div>
{isOfficer && (<>
            <div className="card">
              <span className="card__step" aria-label="Step 2">2</span>
              <h2>Candidates</h2>
              <p>Put names and photographs on the ballot paper in the order they will appear.</p>
              <Link to="/admin/candidates" className="btn btn--quiet">Manage candidates</Link>
            </div>
</>)}
            <div className="card">
              <span className="card__step" aria-label="Step 3">3</span>
              <h2>Voter cards</h2>
              <p>Print QR cards carrying each voter’s access code, then hand them out.</p>
              <Link to="/admin/cards" className="btn btn--quiet">Print cards</Link>
            </div>
{isOfficer && (<>
            <div className="card">
              <span className="card__step" aria-label="Step 4">4</span>
              <h2>The count</h2>
              <p>Watch the tally as it comes in and export the declaration as a PDF.</p>
              <Link to="/results" className="btn btn--quiet">View results</Link>
            </div>
</>)}
          </div>

          {/* --------------------------------------------------------- reset */}
{isOfficer && (<>
          <h2 className="section-title">Test runs</h2>
          <div className="panel" style={{ borderLeft: '3px solid var(--seal)' }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Clearing the count deletes every ballot, sets all candidate totals to zero and marks
              every voter as not yet voted. Use it after a practice run, never during a live election.
            </p>
            <form className="btn-row" onSubmit={reset}>
              <input type="text" aria-label="Type RESET to confirm clearing the count" placeholder="Type RESET"
                style={{ maxWidth: 180 }} required value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
              <button type="submit" className="btn btn--danger" disabled={busy}>Clear the count</button>
            </form>
          </div>
</>)}
        </>
      )}
    </Layout>
  );
}
