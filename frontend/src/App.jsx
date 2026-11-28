import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import DeskGuard from './components/DeskGuard.jsx';
import { useApp } from './context/AppContext.jsx';
import FatalScreen from './components/FatalScreen.jsx';
import Home from './pages/Home.jsx';
import Setup from './pages/Setup.jsx';
import AdminLogin from './pages/AdminLogin.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Voters from './pages/Voters.jsx';
import Candidates from './pages/Candidates.jsx';
import VoterCards from './pages/VoterCards.jsx';
import Results from './pages/Results.jsx';
import VoterLogin from './pages/VoterLogin.jsx';
import Ballot from './pages/Ballot.jsx';
import VoteSuccess from './pages/VoteSuccess.jsx';
import NotFound from './pages/NotFound.jsx';
import Account from './pages/Account.jsx';
import Officers from './pages/Officers.jsx';

/*
 * Route map — original page → React route:
 *   index.php → /            setup.php → /setup          adminlogin.php → /admin/login
 *   admindashboard.php → /admin                          managevoter.php → /admin/voters
 *   managecandidate.php → /admin/candidates              generateQR.php → /admin/cards
 *   results.php → /results   voterlogin.php → /vote      voterpanel.php → /ballot
 *   castvote.php → (API)     votesuccess.php → /vote-success
 *   leaveballot.php, adminlogout.php → (buttons calling the API)
 */
export default function App() {
  const { fatal, meta } = useApp();
  const location = useLocation();

  if (fatal && !(fatal.code === 'NOT_SETUP' && location.pathname === '/setup')) {
    return <FatalScreen error={fatal} />;
  }

  /* A voting desk shows only the voting screens. */
  const DESK_PAGES = ['/vote', '/ballot', '/vote-success'];
  if (meta.desk && !DESK_PAGES.includes(location.pathname)) {
    return <Navigate to="/vote" replace />;
  }

  /* A one-time password must be replaced before anything else. */
  if (meta.isAdmin && meta.mustChangePassword && location.pathname.startsWith('/admin') && location.pathname !== '/admin/account') {
    return <Navigate to="/admin/account" replace />;
  }

  return (
    <>
    <DeskGuard />
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<Dashboard />} />
      <Route path="/admin/voters" element={<Voters />} />
      <Route path="/admin/candidates" element={<Candidates />} />
      <Route path="/admin/cards" element={<VoterCards />} />
      <Route path="/admin/account" element={<Account />} />
      <Route path="/admin/officers" element={<Officers />} />
      <Route path="/results" element={<Results />} />
      <Route path="/vote" element={<VoterLogin />} />
      <Route path="/ballot" element={<Ballot />} />
      <Route path="/vote-success" element={<VoteSuccess />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    </>
  );
}
