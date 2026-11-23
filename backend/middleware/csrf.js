'use strict';
/**
 * CSRF protection (csrf_token / csrf_check from functions.php).
 *
 * The token lives in the session. The React client fetches it from
 * GET /api/csrf and sends it back in the X-CSRF-Token header on every
 * state-changing request. A missing or wrong token gets the same 419 reply
 * the PHP pages gave.
 */
const crypto = require('crypto');

function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  return req.session.csrf;
}

function csrfCheck(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = req.get('X-CSRF-Token') || (req.body && typeof req.body.csrf === 'string' ? req.body.csrf : '');
  const expected = req.session.csrf || '';
  const a = Buffer.from(String(sent));
  const b = Buffer.from(expected);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(419).json({
      code: 'CSRF',
      error: 'This form expired. Go back, reload the page and try again.',
    });
  }
  return next();
}

module.exports = { csrfToken, csrfCheck };
