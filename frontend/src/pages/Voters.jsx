/** The electoral roll (managevoter.php). URL keeps ?q, ?page and ?edit as before. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi, useAfterAction } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { downloadRollPDF } from '../services/pdf.js';

const EMPTY = { voterid: '', name: '', name_local: '', gender: 'Male', email: '', phone: '' };

export default function Voters() {
  useTitle('Voters');
  const api = useApi();
  const navigate = useNavigate();
  const after = useAfterAction();
  const location = useLocation();
  const { meta, setFlashes } = useApp();
  const isOfficer = meta.adminRole !== 'assistant';
  const [confirmAll, setConfirmAll] = useState('');
  const [params] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const page = params.get('page') || '1';
  const editId = params.get('edit');

  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [search, setSearch] = useState(q);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('GET', `/api/admin/voters?q=${encodeURIComponent(q)}&page=${encodeURIComponent(page)}`);
    if (r.ok) setList(r.data);
  }, [api, q, page]);

  // location.key: every redirect back here re-reads the roll, like a page load.
  useEffect(() => { load(); setSearch(q); }, [load, q, location.key]);

  /* Load a voter into the form when ?edit= is present. */
  useEffect(() => {
    if (!editId) { setEditing(null); setForm(EMPTY); return; }
    api('GET', `/api/admin/voters/${encodeURIComponent(editId)}`).then((r) => {
      const v = r.ok ? r.data.voter : null;
      setEditing(v);
      setForm(v ? { voterid: v.voterid, name: v.name, name_local: v.name_local || '', gender: v.gender, email: v.email || '', phone: v.phone || '' } : EMPTY);
    });
  }, [api, editId]);

  const rollUrl = (keepQuery) => (keepQuery && q ? `/admin/voters?q=${encodeURIComponent(q)}` : '/admin/voters');

  /* Success redirects back to the roll, as the PHP form did. A refused form
     keeps what was typed and shows why, instead of clearing it. */
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const r = editing
      ? await api('PUT', `/api/admin/voters/${editing.id}`, form, { quiet: true })
      : await api('POST', '/api/admin/voters', form, { quiet: true });
    setBusy(false);
    if (r.fatal) return;
    if (r.ok) {
      setForm(EMPTY);
      after(r, rollUrl(true));
    } else {
      setFlashes(r.flashes || []);
    }
  }

  async function remove(v) {
    if (!window.confirm(`Remove ${v.name} from the roll?`)) return;
    const r = await api('DELETE', `/api/admin/voters/${v.id}`, undefined, { quiet: true });
    if (!r.fatal) after(r, rollUrl(false));
  }

  async function recode(v) {
    if (!window.confirm('Issue a new access code? The old card stops working.')) return;
    const r = await api('POST', `/api/admin/voters/${v.id}/recode`, {}, { quiet: true });
    if (!r.fatal) after(r, rollUrl(false));
  }

  async function importCsv(e) {
    e.preventDefault();
    const file = fileRef.current && fileRef.current.files[0];
    const fd = new FormData();
    if (file) fd.append('csv', file);
    setBusy(true);
    const r = await api('POST', '/api/admin/voters/import', fd, { quiet: true });
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (!r.fatal) after(r, rollUrl(false));
  }

  async function recodeAll(e) {
    e.preventDefault();
    if (!window.confirm('Give every voter a new access code? Every card printed so far stops working.')) return;
    setBusy(true);
    const r = await api('POST', '/api/admin/voters/recode-all', { confirm: confirmAll }, { quiet: true });
    setBusy(false);
    setConfirmAll('');
    if (!r.fatal) after(r, rollUrl(false));
  }

  function doSearch(e) {
    e.preventDefault();
    navigate(search.trim() ? `/admin/voters?q=${encodeURIComponent(search.trim())}` : '/admin/voters');
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const pageLink = (p) => `/admin/voters?page=${p}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const editLink = (id) => `/admin/voters?edit=${id}${q ? `&q=${encodeURIComponent(q)}` : ''}`;

  return (
    <Layout nav="admin">
      <h1 className="page-title">Electoral roll</h1>
      <p className="page-lede">Everyone listed here may vote once. Each voter gets an access code, which is what their QR card carries.</p>

      {/* ------------------------------------------------- add / edit */}
      <div className="panel">
        <div className="panel__head">
          <h2>{editing ? `Edit ${editing.name}` : 'Add a voter'}</h2>
          {editing && <Link to="/admin/voters" className="link-btn">Cancel</Link>}
        </div>
        <form onSubmit={save}>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="voterid">Voter ID</label>
              <input type="text" id="voterid" required maxLength={30} value={form.voterid} onChange={set('voterid')} />
            </div>
            <div className="field">
              <label htmlFor="name">Full name</label>
              <input type="text" id="name" required maxLength={100} value={form.name} onChange={set('name')} />
            </div>
            <div className="field">
              <label htmlFor="name_local">Name in Telugu <span className="muted">(optional)</span></label>
              <input type="text" id="name_local" lang="te" maxLength={100} value={form.name_local} onChange={set('name_local')}
                style={{ fontFamily: "'Noto Sans Telugu', var(--text)" }} />
            </div>
            <div className="field">
              <label htmlFor="gender">Gender</label>
              <select id="gender" value={form.gender} onChange={set('gender')}>
                {['Male', 'Female', 'Other'].map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="email">Email <span className="muted">(optional)</span></label>
              <input type="email" id="email" maxLength={120} value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label htmlFor="phone">Phone <span className="muted">(optional)</span></label>
              <input type="text" id="phone" maxLength={20} value={form.phone} onChange={set('phone')} />
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: '1.25rem' }}>
            <button type="submit" className="btn" disabled={busy}>{editing ? 'Save changes' : 'Add voter'}</button>
          </div>
        </form>
      </div>

      {/* ----------------------------------------------------- import */}
      <div className="panel">
        <div className="panel__head"><h2>Import a list</h2></div>
        <form className="btn-row" onSubmit={importCsv}>
          <input type="file" ref={fileRef} aria-label="CSV file to import" accept=".csv,text/csv" required style={{ maxWidth: 320 }} />
          <button type="submit" className="btn btn--quiet" disabled={busy}>Import CSV</button>
        </form>
        <p className="hint" style={{ marginTop: '.75rem' }}>
          Columns, in this order: <code className="mono">voterid, name, gender, email, phone, name_te</code> (the last, the
          name in Telugu, is optional).
          A header row is ignored. Duplicate voter IDs are skipped. Access codes are generated automatically.
        </p>
      </div>

      {isOfficer && (
        <div className="panel">
          <div className="panel__head"><h2>New access codes for everyone</h2></div>
          <p className="muted" style={{ marginTop: 0 }}>
            Gives every voter a fresh code in one go — for example after a practice run, or if a sheet of cards went
            missing. Every card printed so far stops working, so print new cards afterwards. Not possible while voting is open.
            To replace one voter’s code, use <strong>New code</strong> on their row.
          </p>
          <form className="btn-row" onSubmit={recodeAll}>
            <input type="text" aria-label="Type NEW CODES to confirm" placeholder="Type NEW CODES" style={{ maxWidth: 200 }}
              required value={confirmAll} onChange={(e) => setConfirmAll(e.target.value)} />
            <button type="submit" className="btn btn--danger" disabled={busy}>Give everyone a new code</button>
          </form>
        </div>
      )}

      {/* ---------------------------------------------------- listing */}
      {!list ? <Loading /> : (
        <>
          <h2 className="section-title">
            {list.total} voter{list.total === 1 ? '' : 's'}{q ? ` matching “${q}”` : ''}
          </h2>

          <div className="panel">
            <div className="panel__head">
              <form className="btn-row" onSubmit={doSearch}>
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search the roll"
                  placeholder="Search name, ID, email or phone" style={{ maxWidth: 280 }} />
                <button type="submit" className="btn btn--quiet">Search</button>
                {q && <Link to="/admin/voters" className="link-btn">Clear</Link>}
              </form>
              <button type="button" className="btn btn--quiet no-print"
                onClick={() => (list.voters.length ? downloadRollPDF(meta.appName, list.voters) : window.alert('Nothing to print.'))}>
                Download roll (PDF)
              </button>
            </div>

            {list.voters.length === 0 ? (
              <div className="empty">{q ? 'No voter matches that search.' : 'The roll is empty. Add a voter above, or import a CSV.'}</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data" id="voterTable">
                    <thead>
                      <tr><th>Voter ID</th><th>Name</th><th>Gender</th><th>Contact</th><th>Access code</th><th>Voted</th><th aria-label="Actions" /></tr>
                    </thead>
                    <tbody>
                      {list.voters.map((v) => (
                        <tr key={v.id}>
                          <td className="mono">{v.voterid}</td>
                          <td>{v.name}{v.name_local && <span className="name-local" lang="te">{v.name_local}</span>}</td>
                          <td>{v.gender}</td>
                          <td className="muted">{v.email || '—'}<br /><span className="mono">{v.phone || ''}</span></td>
                          <td className="mono">{v.qr_token}</td>
                          <td><span className={`badge badge--${v.isvoted ? 'yes' : 'no'}`}>{v.isvoted ? 'YES' : 'NO'}</span></td>
                          <td>
                            <div className="row-actions no-print">
                              <Link className="link-btn" to={editLink(v.id)}>Edit</Link>
                              <button type="button" className="link-btn" onClick={() => recode(v)}>New code</button>
                              {!v.isvoted && isOfficer && (
                                <button type="button" className="link-btn link-btn--danger" onClick={() => remove(v)}>Remove</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {list.pages > 1 && (
                  <div className="btn-row" style={{ marginTop: '1.25rem', justifyContent: 'center' }}>
                    {Array.from({ length: list.pages }, (_, i) => i + 1).map((p) => (
                      <Link key={p} className={`btn ${p === list.page ? '' : 'btn--quiet'}`} to={pageLink(p)}>{p}</Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </Layout>
  );
}
