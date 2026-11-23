'use strict';
/** Public pages: page chrome data, CSRF token, home page, installer. */
const config = require('../config');
const election = require('../services/electionService');
const setupService = require('../services/setupService');
const { csrfToken } = require('../middleware/csrf');
const { isAdmin } = require('../middleware/auth');
const { longDate, str } = require('../utils/helpers');
const { asyncHandler } = require('../utils/http');

/** What every page's header and footer need (header.php / footer.php). */
const meta = asyncHandler(async (req, res) => {
  const status = await election.status();
  res.json({
    appName: config.app.name,
    status,
    statusLabel: election.statusLabel(status),
    isAdmin: isAdmin(req),
    adminName: isAdmin(req) ? req.session.admin_name || 'admin' : null,
    today: longDate(),
  });
});

const csrf = (req, res) => {
  res.json({ token: csrfToken(req) });
};

/** index.php — turnout is only shown once voting is under way. */
const home = asyncHandler(async (req, res) => {
  const status = await election.status();
  let t = { totalVoters: 0, votedCount: 0, turnout: 0 };
  if (status !== 'setup') t = await election.turnout();
  res.json({ status, ...t, resultsPublic: await election.resultsPublic() });
});

/** setup.php (GET) — is the installer still open? */
const setupState = asyncHandler(async (req, res) => {
  res.json({ adminExists: await setupService.adminExists() });
});

/** setup.php (POST) */
const runSetup = asyncHandler(async (req, res) => {
  if (await setupService.adminExists()) {
    return res.status(409).json({ done: [], errors: [], adminExists: true });
  }
  const b = req.body || {};
  const result = await setupService.install({
    username: str(b.username),
    password: typeof b.password === 'string' ? b.password : '',
    confirm: typeof b.confirm === 'string' ? b.confirm : '',
  });
  return res.status(result.errors.length ? 422 : 201).json(result);
});

module.exports = { meta, csrf, home, setupState, runSetup };
