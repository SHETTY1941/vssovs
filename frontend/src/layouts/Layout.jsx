/**
 * Shared page frame (includes/header.php + includes/footer.php).
 * nav: 'admin' | 'public' | 'none'
 */
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { Flashes } from '../components/Notices.jsx';
import { request, resetCsrf } from '../services/api.js';

const ADMIN_LINKS = [
  ['/admin', 'Dashboard'],
  ['/admin/voters', 'Voters'],
  ['/admin/candidates', 'Candidates'],
  ['/admin/cards', 'Voter cards'],
  ['/results', 'Results'],
];

export default function Layout({ nav = 'public', children }) {
  const { meta, flashes } = useApp();
  const navigate = useNavigate();

  async function signOut() {
    try {
      await request('POST', '/api/admin/logout', {});
    } finally {
      resetCsrf();
      navigate('/');
    }
  }

  return (
    <>
      <header className="masthead">
        <div className="masthead__inner">
          <div className="masthead__id">
            <span className="eyebrow">Returning officer’s system</span>
            <Link className="masthead__name" to={meta.isAdmin ? '/admin' : '/'}>{meta.appName}</Link>
          </div>
          <div className="masthead__right">
            <span className={`pill pill--${meta.status}`}>{meta.statusLabel}</span>
            {nav === 'admin' && (
              <button type="button" className="btn btn--ghost" onClick={signOut}>Sign out</button>
            )}
          </div>
        </div>

        {nav === 'admin' && (
          <nav className="subnav" aria-label="Admin sections">
            {ADMIN_LINKS.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) => `subnav__link${isActive ? ' is-current' : ''}`}
              >
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="page">
        <Flashes items={flashes} />
        {children}
      </main>

      <footer className="colophon">
        <span>{meta.appName}</span>
        <span className="colophon__sep">·</span>
        <span>{meta.today}</span>
      </footer>
    </>
  );
}
