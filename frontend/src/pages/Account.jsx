/** My account: change your own password (required after a one-time password). */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';

export default function Account() {
  useTitle('My account');
  const api = useApi();
  const { refreshMeta, queueFlashes, setFlashes } = useApp();
  const navigate = useNavigate();
  const [me, setMe] = useState(null);
  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('GET', '/api/admin/account').then((r) => r.ok && setMe(r.data)); }, [api]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const r = await api('POST', '/api/admin/account/password', form, { quiet: true });
    setBusy(false);
    setForm({ current: '', password: '', confirm: '' });
    if (r.fatal) return;
    if (r.ok) {
      await refreshMeta(); // the menu must know the one-time password is gone before moving on
      queueFlashes(r.flashes || []);
      navigate('/admin');
    } else {
      setFlashes(r.flashes || []);
    }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <Layout nav="admin">
      <h1 className="page-title">My account</h1>
      {!me ? <Loading /> : (
        <>
          <p className="page-lede">
            Signed in as <strong>{me.name}</strong>, {{ super_admin: 'super admin', officer: 'election officer', assistant: 'desk assistant' }[me.role]}.
          </p>
          {me.mustChange && <Notice type="info">You signed in with a one-time password. Choose your own password to continue.</Notice>}
          <div className="panel" style={{ maxWidth: 560 }}>
            <div className="panel__head"><h2>Change password</h2></div>
            <form onSubmit={submit}>
              <div className="field" style={{ marginBottom: '1rem' }}>
                <label htmlFor="current">{me.mustChange ? 'One-time password' : 'Current password'}</label>
                <input id="current" type="password" required autoComplete="current-password" value={form.current} onChange={set('current')} />
              </div>
              <div className="field" style={{ marginBottom: '1rem' }}>
                <label htmlFor="password">New password</label>
                <input id="password" type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} />
                <span className="hint">At least 10 characters, not containing your username. A few unrelated words make a strong, memorable password.</span>
              </div>
              <div className="field" style={{ marginBottom: '1.5rem' }}>
                <label htmlFor="confirm">Repeat the new password</label>
                <input id="confirm" type="password" required minLength={10} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
              </div>
              <button type="submit" className="btn" disabled={busy}>Change password</button>
              <p className="hint" style={{ marginTop: '.75rem' }}>Changing your password signs you out on every other device.</p>
            </form>
          </div>
        </>
      )}
    </Layout>
  );
}
