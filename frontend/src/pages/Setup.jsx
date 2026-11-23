/** First-run installer (setup.php). Locks itself once an officer exists. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import { Notice } from '../components/Notices.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';

export default function Setup() {
  useTitle('Setup');
  const api = useApi();
  const { refreshMeta } = useApp();
  const [adminExists, setAdminExists] = useState(null);
  const [form, setForm] = useState({ username: '', password: '', confirm: '' });
  const [errors, setErrors] = useState([]);
  const [done, setDone] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('GET', '/api/setup').then((r) => r.ok && setAdminExists(r.data.adminExists));
  }, [api]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const r = await api('POST', '/api/setup', form);
    setBusy(false);
    setErrors(r.data.errors || []);
    setDone(r.data.done || []);
    if (r.data.adminExists) {
      setAdminExists(true);
      refreshMeta();
    }
    setForm((f) => ({ ...f, password: '', confirm: '' }));
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <Layout nav="none">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        <h1 className="page-title">Set up the election system</h1>
        <p className="page-lede">This page prepares the database and creates the first administrator account. It runs once.</p>

        {errors.map((m) => <Notice key={m} type="error">{m}</Notice>)}
        {done.map((m) => <Notice key={m} type="ok">{m}</Notice>)}

        {adminExists === null && <Loading />}

        {adminExists === true && (
          <div className="panel">
            <h2 className="section-title">Setup is finished</h2>
            <p>An administrator already exists, so this page is now locked.</p>
            <Link className="btn" to="/admin/login">Go to admin sign-in</Link>
          </div>
        )}

        {adminExists === false && (
          <div className="panel">
            <form onSubmit={submit}>
              <div className="field" style={{ marginBottom: '1rem' }}>
                <label htmlFor="username">Administrator username</label>
                <input type="text" id="username" required autoFocus maxLength={50} value={form.username} onChange={set('username')} />
              </div>
              <div className="field" style={{ marginBottom: '1rem' }}>
                <label htmlFor="password">Password</label>
                <input type="password" id="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" />
                <span className="hint">At least 8 characters. It is stored as a bcrypt hash.</span>
              </div>
              <div className="field" style={{ marginBottom: '1.5rem' }}>
                <label htmlFor="confirm">Repeat the password</label>
                <input type="password" id="confirm" required minLength={8} value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
              </div>
              <button type="submit" className="btn btn--block" disabled={busy}>
                {busy ? 'Creating…' : 'Create the database and admin'}
              </button>
            </form>
          </div>
        )}
      </div>
    </Layout>
  );
}
