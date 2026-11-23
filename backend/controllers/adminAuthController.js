'use strict';
/** Officer sign-in and sign-out (adminlogin.php / adminlogout.php). */
const bcrypt = require('bcryptjs');
const config = require('../config');
const adminModel = require('../models/adminModel');
const setupService = require('../services/setupService');
const { isAdmin } = require('../middleware/auth');
const { regenerateKeep } = require('../utils/session');
const { asyncHandler } = require('../utils/http');
const { str } = require('../utils/helpers');

// A real bcrypt hash of a random string: comparing against it takes the same
// time as a real account, so the reply cannot reveal which usernames exist.
const DUMMY_HASH = bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), config.bcryptCost);

/** GET — is there an officer yet, and is this browser already signed in? */
const state = asyncHandler(async (req, res) => {
  res.json({ isAdmin: isAdmin(req), needsSetup: !(await setupService.adminExists()) });
});

/** POST — sign in, with the original per-session throttle. */
const login = asyncHandler(async (req, res) => {
  if (isAdmin(req)) return res.json({ redirect: '/admin' });

  const limit = config.app.loginAttemptLimit;
  const nowSec = Math.floor(Date.now() / 1000);
  const attempts = req.session.login_attempts || { count: 0, until: 0 };
  const lockedFor = Math.max(0, (attempts.until || 0) - nowSec);

  if (lockedFor > 0) {
    return res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(lockedFor / 60)} minute(s).` });
  }

  const username = str(req.body && req.body.username);
  const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';

  const admin = await adminModel.findByName(username);
  const hash = admin ? admin.password : DUMMY_HASH;
  const valid = (await bcrypt.compare(password, hash)) && admin !== null;

  if (valid) {
    await regenerateKeep(req); // defeats session fixation
    req.session.admin_logged_in = true;
    req.session.admin_name = admin.name;
    req.session.admin_id = Number(admin.id);
    delete req.session.login_attempts;

    /* Re-hash if the configured cost has moved on since the account was made. */
    if (bcrypt.getRounds(hash) !== config.bcryptCost) {
      await adminModel.updatePassword(admin.id, await bcrypt.hash(password, config.bcryptCost));
    }
    return res.json({ redirect: '/admin' });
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

/** POST — sign out: the whole session goes, and the cookie with it. */
const logout = (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie(config.session.cookieName, { path: '/' });
    return res.json({ redirect: '/' });
  });
};

module.exports = { state, login, logout };
