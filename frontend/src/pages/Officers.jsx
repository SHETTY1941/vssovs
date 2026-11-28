/** Officer accounts and roles (returning officer only). */
import { useCallback, useEffect, useState } from 'react';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

const ROLE_NAME = { super_admin: 'Super admin', officer: 'Election officer', assistant: 'Desk assistant' };

export default function Officers() {
  useTitle('Officers');
  const api = useApi();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ username: '', role: 'assistant' });
  const [issued, setIssued] = useState(null); // { name, password } shown once
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('GET', '/api/admin/officers');
    if (r.ok) setData(r.data);
  }, [api]);
  useEffect(() => { load(); }, [load]);

  async function act(method, url, body, name) {
    setBusy(true);
    const r = await api(method, url, body);
    setBusy(false);
    if (r.ok && r.data.tempPassword) setIssued({ name, password: r.data.tempPassword });
    load();
    return r;
  }

  async function create(e) {
    e.preventDefault();
    const r = await act('POST', '/api/admin/officers', form, form.username);
    if (r.ok) setForm({ username: '', role: 'assistant' });
  }

  return (
    <Layout nav="admin">
      <h1 className="page-title">Staff</h1>
      <p className="page-lede">Who can sign in. Desk assistants manage the roll, print cards and unlock voting desks. Election officers also run elections: candidates, stages, results and online approvals. Super admins also manage staff accounts and system settings.</p>

      {issued && (
        <Notice type="warn">
          One-time password for <strong>{issued.name}</strong>:{' '}
          <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 600 }} id="tempPassword">{issued.password}</span>
          <br />Give it to them in person. It is shown only now; they choose their own password when they first sign in.
          <div style={{ marginTop: '.5rem' }}><button type="button" className="link-btn" onClick={() => setIssued(null)}>I have noted it — hide</button></div>
        </Notice>
      )}

      <div className="panel">
        <div className="panel__head"><h2>Add an account</h2></div>
        <form className="field-grid" onSubmit={create}>
          <div className="field">
            <label htmlFor="newUser">Username</label>
            <input id="newUser" type="text" required minLength={3} maxLength={50} pattern="[A-Za-z0-9._\-]+" autoComplete="off"
              value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            <span className="hint">Letters, numbers, dots, dashes or underscores.</span>
          </div>
          <div className="field">
            <label htmlFor="newRole">Role</label>
            <select id="newRole" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="assistant">Desk assistant</option>
              <option value="officer">Election officer</option>
              <option value="super_admin">Super admin</option>
            </select>
          </div>
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn" disabled={busy}>Create account</button>
          </div>
        </form>
      </div>

      {!data ? <Loading /> : (
        <div className="panel">
          <div className="table-wrap">
            <table className="data" id="officerTable">
              <thead><tr><th>Username</th><th>Role</th><th>Status</th><th>Last sign-in</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {data.officers.map((o) => {
                  const me = o.id === data.me;
                  return (
                    <tr key={o.id}>
                      <td><strong>{o.name}</strong>{me && <span className="muted"> (you)</span>}</td>
                      <td>
                        {me ? ROLE_NAME[o.role] : (
                          <select aria-label={`Role for ${o.name}`} value={o.role} disabled={busy}
                            onChange={(e) => act('POST', `/api/admin/officers/${o.id}/role`, { role: e.target.value })}>
                            <option value="assistant">Desk assistant</option>
                            <option value="officer">Election officer</option>
                            <option value="super_admin">Super admin</option>
                          </select>
                        )}
                      </td>
                      <td>
                        <span className={`badge badge--${o.active ? 'yes' : 'no'}`}>{o.active ? 'Active' : 'Switched off'}</span>
                        {o.locked && <span className="badge badge--no" style={{ marginLeft: '.3rem' }}>Locked</span>}
                        {o.mustChange && <span className="hint" style={{ marginTop: '.2rem' }}>Has not chosen a password yet</span>}
                      </td>
                      <td className="muted">{o.lastLogin || 'Never'}</td>
                      <td>
                        {!me && (
                          <div className="row-actions">
                            <button type="button" className="link-btn" disabled={busy}
                              onClick={() => window.confirm(`Reset ${o.name}'s password? They are signed out everywhere and get a one-time password.`)
                                && act('POST', `/api/admin/officers/${o.id}/reset-password`, {}, o.name)}>Reset password</button>
                            <button type="button" className={`link-btn ${o.active ? 'link-btn--danger' : ''}`} disabled={busy}
                              onClick={() => act('POST', `/api/admin/officers/${o.id}/active`, { active: o.active ? '0' : '1' })}>
                              {o.active ? 'Switch off' : 'Switch on'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Layout>
  );
}
