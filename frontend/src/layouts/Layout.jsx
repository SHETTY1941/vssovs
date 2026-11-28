/**
 * Shared page frame (includes/header.php + includes/footer.php).
 * nav: 'admin' | 'public' | 'none'
 */
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { Flashes } from '../components/Notices.jsx';
import { request, resetCsrf } from '../services/api.js';
import ElectionSwitcher from '../components/ElectionSwitcher.jsx';

// [path, label, roles allowed]
const ADMIN_LINKS = [
  ['/admin', 'Dashboard', ['super_admin', 'officer', 'assistant']],
  ['/admin/voters', 'Voters', ['super_admin', 'officer', 'assistant']],
  ['/admin/candidates', 'Candidates', ['super_admin', 'officer']],
  ['/admin/cards', 'Voter cards', ['super_admin', 'officer', 'assistant']],
  ['/results', 'Results', ['super_admin', 'officer']],
  ['/admin/officers', 'Staff', ['super_admin']],
  ['/admin/account', 'My account', ['super_admin', 'officer', 'assistant']],
];

export default function Layout({ nav: navWanted = 'public', children }) {
  const { meta, flashes, lang, setLang, t } = useApp();
  const nav = meta.desk ? 'none' : navWanted; // a voting desk has no way out
  const voterFacing = navWanted !== 'admin';
  const tr = voterFacing ? t : (x) => x;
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
            <span className="masthead__logo" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M9 2h6v6.5l-3 2-3-2V2zm-6 9h4.6l3.3 2.2a2 2 0 0 0 2.2 0L16.4 11H21v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V11zm5 5v2h8v-2H8z" /></svg>
            </span>
            <span className="masthead__text">
              <span className="eyebrow">{tr(meta.desk ? 'Voting desk' : 'Committee election')}</span>
              {meta.desk
                ? <span className="masthead__name">{meta.appName}</span>
                : <Link className="masthead__name" to={meta.isAdmin ? '/admin' : '/'}>{meta.appName}</Link>}
            </span>
          </div>
          <div className="masthead__right">
            {voterFacing && (
              <div className="lang-switch" role="group" aria-label="Language">
                <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
                <button type="button" aria-pressed={lang === 'te'} onClick={() => setLang('te')} lang="te">తెలుగు</button>
              </div>
            )}
            <span className={`pill pill--${meta.status}`}>{tr(meta.statusLabel)}</span>
            {nav === 'admin' && (
              <button type="button" className="btn btn--ghost" onClick={signOut}>Sign out</button>
            )}
          </div>
        </div>

        {nav === 'admin' && <ElectionSwitcher />}
        {nav === 'admin' && (
          <nav className="subnav" aria-label="Admin sections">
            {ADMIN_LINKS.filter(([, , roles]) => roles.includes(meta.adminRole || 'super_admin')).map(([to, label]) => (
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
        <Flashes items={flashes} t={tr} />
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
