'use strict';
/** Public pages: page chrome data, CSRF token, home page, installer. */
const config = require('../config');
const election = require('../services/electionService');
const setupService = require('../services/setupService');
const { csrfToken } = require('../middleware/csrf');
const { currentAdmin } = require('../middleware/auth');
const { longDate, str } = require('../utils/helpers');
const desk = require('../services/deskService');
const { asyncHandler } = require('../utils/http');

/** What every page's header and footer need (header.php / footer.php). */
const meta = asyncHandler(async (req, res) => {
  const status = await election.status();
  const admin = await currentAdmin(req);
  res.json({
    appName: config.app.name,
    status,
    statusLabel: election.statusLabel(status),
    isAdmin: Boolean(admin),
    adminName: admin ? admin.name : null,
    adminRole: admin ? admin.role : null,
    mustChangePassword: admin ? admin.mustChange : false,
    today: longDate(),
    desk: await desk.isDesk(req),
    election: await (async () => { const e = await election.current(); return { id: e.id, name: e.name, mode: e.mode }; })(),
  });
});

const csrf = (req, res) => {
  res.json({ token: csrfToken(req) });
};

/** index.php — the stage of the election. Live counts are for the officer's
 *  dashboard and the results page, not the public screen at the desk. */
const home = asyncHandler(async (req, res) => {
  const status = await election.status();
  // Every election's public facts (never counts or rolls), for the home page.
  const all = (await require('../models/electionModel').list()).map((e) => ({
    id: Number(e.id), name: e.name, mode: e.mode, status: election.effectiveStatus(e),
    votingStartsAt: e.voting_starts_at, votingEndsAt: e.voting_ends_at, resultsPublic: Number(e.results_public) === 1,
  }));
  res.json({ status, resultsPublic: await election.resultsPublic(), elections: all });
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

/** Before installation there is no election yet. */
const metaBeforeSetup = (req, res) => res.json({
  appName: config.app.name, status: 'setup', statusLabel: 'Not started', isAdmin: false,
  adminName: null, adminRole: null, mustChangePassword: false, today: longDate(), desk: false, election: null,
});

module.exports = { meta, metaBeforeSetup, csrf, home, setupState, runSetup };
