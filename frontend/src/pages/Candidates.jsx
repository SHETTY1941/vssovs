/** The ballot paper (managecandidate.php). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi, useAfterAction } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { downloadCandidatePDF } from '../services/pdf.js';

const EMPTY = { voterid: '', name: '', gender: 'Male', email: '', phone: '' };

export default function Candidates() {
  useTitle('Candidates');
  const api = useApi();
  const after = useAfterAction();
  const location = useLocation();
  const { meta, setFlashes } = useApp();
  const [params] = useSearchParams();
  const editId = params.get('edit');

  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const photoRef = useRef(null);
  const csvRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('GET', '/api/admin/candidates');
    if (r.ok) setData(r.data);
  }, [api]);

  useEffect(() => { load(); }, [load, location.key]);

  useEffect(() => {
    if (!editId) { setEditing(null); setForm(EMPTY); return; }
    api('GET', `/api/admin/candidates/${encodeURIComponent(editId)}`).then((r) => {
      const c = r.ok ? r.data.candidate : null;
      setEditing(c);
      setForm(c ? { voterid: c.voterid, name: c.name, gender: c.gender, email: c.email || '', phone: c.phone || '' } : EMPTY);
    });
  }, [api, editId]);

  const locked = data ? data.locked : false;

  async function save(e) {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    const file = photoRef.current && photoRef.current.files[0];
    if (file) fd.append('photo', file);
    setBusy(true);
    const r = editing
      ? await api('PUT', `/api/admin/candidates/${editing.id}`, fd, { quiet: true })
      : await api('POST', '/api/admin/candidates', fd, { quiet: true });
    setBusy(false);
    if (r.fatal) return;
    if (r.ok) {
      setForm(EMPTY);
      if (photoRef.current) photoRef.current.value = '';
      after(r, '/admin/candidates');
    } else {
      setFlashes(r.flashes || []);
    }
  }

  async function remove(c) {
    if (!window.confirm(`Remove ${c.name} from the ballot paper?`)) return;
    const r = await api('DELETE', `/api/admin/candidates/${c.id}`, undefined, { quiet: true });
    if (!r.fatal) after(r, '/admin/candidates');
  }

  async function importCsv(e) {
    e.preventDefault();
    const file = csvRef.current && csvRef.current.files[0];
    const fd = new FormData();
    if (file) fd.append('csv', file);
    setBusy(true);
    const r = await api('POST', '/api/admin/candidates/import', fd, { quiet: true });
    setBusy(false);
    if (csvRef.current) csvRef.current.value = '';
    if (!r.fatal) after(r, '/admin/candidates');
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const count = data ? data.candidates.length : 0;

  return (
    <Layout nav="admin">
      <h1 className="page-title">Ballot paper</h1>
      <p className="page-lede">Candidates appear to voters in alphabetical order, each with the photograph you upload here.</p>

      {locked && (
        <Notice type="info">
          Voting has started, so the ballot paper is locked. To change it, set the election back to{' '}
          <Link to="/admin">setup mode</Link> — bear in mind that any votes already cast will remain.
        </Notice>
      )}

      {/* ------------------------------------------------- add / edit */}
      <div className="panel">
        <div className="panel__head">
          <h2>{editing ? `Edit ${editing.name}` : 'Add a candidate'}</h2>
          {editing && <Link to="/admin/candidates" className="link-btn">Cancel</Link>}
        </div>
        <form onSubmit={save}>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="voterid">Voter ID</label>
              <input type="text" id="voterid" required maxLength={30} value={form.voterid} onChange={set('voterid')} disabled={locked} />
              <span className="hint">Must already be on the electoral roll.</span>
            </div>
            <div className="field">
              <label htmlFor="name">Name on the ballot</label>
              <input type="text" id="name" required maxLength={100} value={form.name} onChange={set('name')} disabled={locked} />
            </div>
            <div className="field">
              <label htmlFor="gender">Gender</label>
              <select id="gender" value={form.gender} onChange={set('gender')} disabled={locked}>
                {['Male', 'Female', 'Other'].map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="email">Email <span className="muted">(optional)</span></label>
              <input type="email" id="email" maxLength={120} value={form.email} onChange={set('email')} disabled={locked} />
            </div>
            <div className="field">
              <label htmlFor="phone">Phone <span className="muted">(optional)</span></label>
              <input type="text" id="phone" maxLength={20} value={form.phone} onChange={set('phone')} disabled={locked} />
            </div>
            <div className="field">
              <label htmlFor="photo">Photograph</label>
              <input type="file" id="photo" ref={photoRef} accept="image/jpeg,image/png,image/webp" disabled={locked} />
              <span className="hint">
                A passport-size photo (35 × 45 mm, portrait). JPG, PNG or WebP, up to 2 MB.
                {editing && editing.photo ? ' Leave empty to keep the current photo.' : ''}
              </span>
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: '1.25rem' }}>
            <button type="submit" className="btn" disabled={locked || busy}>{editing ? 'Save changes' : 'Add candidate'}</button>
          </div>
        </form>
      </div>

      {/* ----------------------------------------------------- import */}
      <div className="panel">
        <div className="panel__head"><h2>Import candidates from a CSV file</h2></div>
        <form className="btn-row" onSubmit={importCsv}>
          <input type="file" ref={csvRef} aria-label="Candidate CSV file" accept=".csv,text/csv" required style={{ maxWidth: 320 }} disabled={locked} />
          <button type="submit" className="btn btn--quiet" disabled={locked || busy}>Import candidates</button>
        </form>
        <p className="hint" style={{ marginTop: '.75rem' }}>
          Same columns as the voter list: <code className="mono">voterid, name, gender, email, phone</code>. A header row is
          ignored. Each candidate must already be on the electoral roll; anyone not on it, already standing, or with an
          invalid email is skipped and counted. Add photos afterwards with Edit.
        </p>
      </div>

      {/* ---------------------------------------------------- listing */}
      {!data ? <Loading /> : (
        <>
          <h2 className="section-title">{count} candidate{count === 1 ? '' : 's'} standing</h2>
          <div className="panel">
            {count === 0 ? (
              <div className="empty">No one is standing yet. Add the first candidate above.</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data" id="candidateTable">
                    <thead>
                      <tr><th>Photo</th><th>Voter ID</th><th>Name</th><th>Gender</th><th>Contact</th><th>Votes</th><th aria-label="Actions" /></tr>
                    </thead>
                    <tbody>
                      {data.candidates.map((c) => (
                        <tr key={c.id}>
                          <td>
                            {c.photoUrl
                              ? <img className="thumb" src={c.photoUrl} alt={c.name} />
                              : <span className="thumb" style={{ display: 'grid', placeItems: 'center', color: 'var(--ink-faint)' }}>—</span>}
                          </td>
                          <td className="mono">{c.voterid}</td>
                          <td>{c.name}</td>
                          <td>{c.gender}</td>
                          <td className="muted">{c.email || '—'}<br /><span className="mono">{c.phone || ''}</span></td>
                          <td className="mono" style={{ fontSize: '1.05rem' }}>{c.votes}</td>
                          <td>
                            <div className="row-actions no-print">
                              <Link className="link-btn" to={`/admin/candidates?edit=${c.id}`}>Edit</Link>
                              {!locked && c.votes === 0 && (
                                <button type="button" className="link-btn link-btn--danger" onClick={() => remove(c)}>Remove</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="btn-row no-print" style={{ marginTop: '1.25rem' }}>
                  <button type="button" className="btn btn--quiet" onClick={() => downloadCandidatePDF(meta.appName, data.candidates)}>
                    Download candidate list (PDF)
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Layout>
  );
}
