/** Returning officer sign-in (adminlogin.php). */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

export default function AdminLogin() {
  useTitle('Sign in');
  const api = useApi();
  const navigate = useNavigate();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('GET', '/api/admin/session').then((r) => {
      if (!r.ok) return;
      if (r.data.isAdmin) navigate('/admin', { replace: true });
      setNeedsSetup(r.data.needsSetup);
    });
  }, [api, navigate]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const r = await api('POST', '/api/admin/login', form);
    setBusy(false);
    if (!r.redirected) {
      setError(r.data.error || '');
      setForm((f) => ({ ...f, password: '' }));
    }
  }

  return (
    <Layout nav="public">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        <h1 className="page-title">Returning officer sign-in</h1>
        <p className="page-lede">Voter management, candidates, cards and results.</p>

        {needsSetup && (
          <Notice type="info">No administrator exists yet. Open <Link to="/setup">the installer</Link> to create one.</Notice>
        )}
        {error && <Notice type="error">{error}</Notice>}

        <div className="panel">
          <form onSubmit={submit}>
            <div className="field" style={{ marginBottom: '1rem' }}>
              <label htmlFor="username">Username</label>
              <input type="text" id="username" required autoFocus autoComplete="username"
                value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: '1.5rem' }}>
              <label htmlFor="password">Password</label>
              <input type="password" id="password" required autoComplete="current-password"
                value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <button type="submit" className="btn btn--block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
        </div>

        <p style={{ marginTop: '1.5rem' }}><Link to="/">Back to the home page</Link></p>
      </div>
    </Layout>
  );
}
