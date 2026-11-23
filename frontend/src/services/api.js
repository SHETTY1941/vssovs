/**
 * Talks to the Express API. Same-origin only: the session cookie and the
 * CSRF token work exactly as they did for the PHP forms.
 */

export class FatalError extends Error {
  constructor(code, data = {}) {
    super(code);
    this.code = code; // DB_DOWN | NOT_SETUP | SERVER_DOWN
    this.data = data;
  }
}

let csrfToken = null;

export function resetCsrf() {
  csrfToken = null;
}

async function getToken() {
  if (!csrfToken) {
    const res = await fetch('/api/csrf', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new FatalError(res.status === 503 ? 'DB_DOWN' : 'SERVER_DOWN');
    csrfToken = (await res.json()).token;
  }
  return csrfToken;
}

/** Returns { ok, status, data }. Throws FatalError when the system itself is unavailable. */
export async function request(method, url, body) {
  const headers = { Accept: 'application/json' };
  let payload;
  if (method !== 'GET') headers['X-CSRF-Token'] = await getToken();
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new FatalError('SERVER_DOWN');
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    if (res.status >= 500) throw new FatalError('SERVER_DOWN');
  }

  if (res.status === 503 && (data.code === 'DB_DOWN' || data.code === 'NOT_SETUP')) {
    throw new FatalError(data.code, data);
  }
  if (res.status === 419) resetCsrf(); // the next request fetches a fresh token
  return { ok: res.ok, status: res.status, data };
}
