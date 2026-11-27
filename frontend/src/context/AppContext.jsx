/**
 * Page-wide state: what header.php and footer.php used to compute on every
 * request (election status, app name, signed-in officer), one-shot flash
 * messages that survive a navigation, and the "system unavailable" screens.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { request, FatalError } from '../services/api.js';

const AppContext = createContext(null);

const DEFAULT_META = {
  appName: 'VSSTOVS Committee Election',
  status: 'setup',
  statusLabel: 'Not started',
  isAdmin: false,
  adminName: null,
  today: '',
  desk: false,
};

export function AppProvider({ children }) {
  const location = useLocation();
  const [meta, setMeta] = useState(DEFAULT_META);
  const [flashes, setFlashes] = useState([]);
  const [fatal, setFatal] = useState(null);
  const [fsUnavailable, setFsUnavailable] = useState(false); // full screen refused on this device
  const pending = useRef([]);
  const lastKey = useRef(null);

  const refreshMeta = useCallback(async () => {
    try {
      const r = await request('GET', '/api/meta');
      if (r.ok) setMeta(r.data);
    } catch (e) {
      if (e instanceof FatalError) setFatal(e);
    }
  }, []);

  /* A new page: show the messages queued for it, drop the old ones, and
     re-read the header data — like a fresh PHP page load. */
  useEffect(() => {
    if (lastKey.current === location.key) return; // StrictMode re-run
    lastKey.current = location.key;
    setFlashes(pending.current);
    pending.current = [];
    setFatal(null);
    refreshMeta();
    window.scrollTo(0, 0);
  }, [location.key, refreshMeta]);

  const queueFlashes = useCallback((list) => {
    // The same message twice (e.g. a request repeated by React's dev-mode
    // double effects) is shown once.
    const seen = new Set(pending.current.map((f) => `${f.type}|${f.message}`));
    const fresh = list.filter((f) => !seen.has(`${f.type}|${f.message}`) && seen.add(`${f.type}|${f.message}`));
    pending.current = [...pending.current, ...fresh];
  }, []);

  const value = { meta, refreshMeta, flashes, setFlashes, queueFlashes, fatal, setFatal, fsUnavailable, setFsUnavailable };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  return useContext(AppContext);
}
