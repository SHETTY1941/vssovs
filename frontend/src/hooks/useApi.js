/**
 * The PHP pages answered every form with "flash a message, redirect".
 * This hook applies the same contract to API replies:
 *   { flash: [...], redirect: '/path' }
 */
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { request, FatalError } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';

export function useApi() {
  const navigate = useNavigate();
  const { setFlashes, queueFlashes, setFatal } = useApp();

  return useCallback(
    async (method, url, body, { quiet = false } = {}) => {
      try {
        const r = await request(method, url, body);
        let list = r.data.flash || [];
        if (r.status === 419) list = [{ message: r.data.error, type: 'error' }];
        r.flashes = list;
        if (r.data.redirect) {
          queueFlashes(list);
          navigate(r.data.redirect);
          r.redirected = true;
        } else if (list.length && !quiet) {
          setFlashes(list);
        }
        return r;
      } catch (e) {
        if (e instanceof FatalError) {
          setFatal(e);
          return { ok: false, status: 503, data: {}, fatal: true };
        }
        throw e;
      }
    },
    [navigate, setFlashes, queueFlashes, setFatal]
  );
}

/**
 * POST-redirect-GET, as the PHP forms did: queue the reply's messages for
 * the next page and go there. Going to the same address still counts as a
 * fresh page load, so the data is re-read and the messages shown.
 */
export function useAfterAction() {
  const navigate = useNavigate();
  const { queueFlashes } = useApp();
  return useCallback((r, target) => {
    queueFlashes(r.flashes || []);
    const here = `${window.location.pathname}${window.location.search}`;
    navigate(target, { replace: here === target });
  }, [navigate, queueFlashes]);
}
