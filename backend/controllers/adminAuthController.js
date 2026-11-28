'use strict';
/**
 * Officer sign-in and sign-out (adminlogin.php / adminlogout.php), now with
 * roles. Three throttles stack up: per browser session (5 tries / 15 min, as
 * before), per network address, and per account (10 tries / 15 min, so
 * guessing from many browsers does not help).
 */
const bcrypt = require('bcryptjs');
const config = require('../config');
const { one, run } = require('../models/db');
const setupService = require('../services/setupService');
const { isAdmin, currentAdmin } = require('../middleware/auth');
const { regenerateKeep } = require('../utils/session');
const { asyncHandler } = require('../utils/http');
const { str } = require('../utils/helpers');

const ACCOUNT_LIMIT = 10;
// A real bcrypt hash of a random string: unknown usernames take as long as real ones.
const DUMMY_HASH = bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), config.bcryptCost);

const state = asyncHandler(async (req, res) => {
  const admin = await currentAdmin(req);
  res.json({ isAdmin: Boolean(admin), needsSetup: !(await setupService.adminExists()) });
});

const login = asyncHandler(async (req, res) => {
  if (await currentAdmin(req)) return res.json({ redirect: '/admin' });

  const limit = config.app.loginAttemptLimit;
  const nowSec = Math.floor(Date.now() / 1000);
  const attempts = req.session.login_attempts || { count: 0, until: 0 };
  const lockedFor = Math.max(0, (attempts.until || 0) - nowSec);
  if (lockedFor > 0) {
    return res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(lockedFor / 60)} minute(s).` });
  }

  const username = str(req.body && req.body.username);
  const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';

  const admin = await one(
    `SELECT id, name, password, role, active, session_version, failed_logins,
            UNIX_TIMESTAMP(locked_until) AS locked_until, UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS now_ts
     FROM admin WHERE name = ? LIMIT 1`, [username]);

  const dbNow = admin ? Number(admin.now_ts) : nowSec; // the database clock decides, in UTC
  const accountLocked = admin && admin.locked_until && Number(admin.locked_until) > dbNow;
  const hash = admin ? admin.password : DUMMY_HASH;
  const matches = await bcrypt.compare(password, hash); // always runs: constant time
  const valid = matches && admin && Number(admin.active) === 1 && !accountLocked;

  if (accountLocked && matches) {
    return res.status(429).json({ error: `This account is locked after too many wrong passwords. Try again in ${Math.ceil((Number(admin.locked_until) - dbNow) / 60)} minute(s).` });
  }

  if (valid) {
    await regenerateKeep(req); // defeats session fixation
    delete req.session.desk; // an officer's browser is not a voting desk
    req.session.admin_logged_in = true;
    req.session.admin_id = Number(admin.id);
    req.session.admin_name = admin.name;
    req.session.admin_role = admin.role;
    req.session.admin_sv = Number(admin.session_version);
    req.session.admin_since = Date.now();
    delete req.session.login_attempts;
    await run('UPDATE admin SET failed_logins = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP() WHERE id = ?', [admin.id]);
    /* Re-hash when the configured cost has moved on (PHP-era hashes used 10). */
    if (bcrypt.getRounds(hash) !== config.bcryptCost) {
      await run('UPDATE admin SET password = ? WHERE id = ?', [await bcrypt.hash(password, config.bcryptCost), admin.id]);
    }
    return res.json({ redirect: '/admin' });
  }

  /* Count against the account too, so many browsers cannot share the guessing. */
  if (admin && !matches) {
    const failed = Number(admin.failed_logins) + 1;
    if (failed >= ACCOUNT_LIMIT) {
      await run('UPDATE admin SET failed_logins = 0, locked_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE) WHERE id = ?', [admin.id]);
    } else {
      await run('UPDATE admin SET failed_logins = ? WHERE id = ?', [failed, admin.id]);
    }
  }

  attempts.count = (attempts.count || 0) + 1;
  let error;
  let status = 401;
  if (attempts.count >= limit) {
    attempts.until = nowSec + 900;
    attempts.count = 0;
    error = 'Too many attempts. Try again in 15 minutes.';
    status = 429;
  } else {
    error = `That username and password do not match. ${limit - attempts.count} attempt(s) left.`;
  }
  req.session.login_attempts = attempts;
  return res.status(status).json({ error });
});

const logout = (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie(config.session.cookieName, { path: '/' });
    return res.json({ redirect: '/' });
  });
};

module.exports = { state, login, logout, isAdmin };
