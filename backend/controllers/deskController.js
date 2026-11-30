'use strict';
/** Voting desks: unlock a device, keep it alive, and the officer's desk settings. */
const desk = require('../services/deskService');
const elections = require('../models/electionModel');
const { currentElectionId } = require('../utils/electionContext');
const { regenerateKeep, clearVoter } = require('../utils/session');
const { asyncHandler, flash } = require('../utils/http');
const { dropAdmin } = require('../middleware/auth');

/** GET /api/desk — is this device a desk? (Also keeps a quiet desk's session alive.) */
const state = asyncHandler(async (req, res) => {
  res.json({ desk: await desk.isDesk(req), required: await desk.required() });
});

/** POST /api/desk/unlock {code} — turn this device into a voting desk. */
const unlock = asyncHandler(async (req, res) => {
  const nowSec = Math.floor(Date.now() / 1000);
  let tries = req.session.desk_tries || { count: 0, until: 0 };
  if ((tries.until || 0) > nowSec) {
    return res.status(429).json({ error: `Too many wrong desk codes. Wait ${Math.ceil((tries.until - nowSec) / 60)} minute(s).` });
  }
  const code = req.body && typeof req.body.code === 'string' ? req.body.code : '';
  const target = await desk.electionForCode(code);
  if (!target) {
    tries.count = (tries.count || 0) + 1;
    if (tries.count >= 10) {
      tries = { count: 0, until: nowSec + 600 };
      req.session.desk_tries = tries;
      return res.status(429).json({ error: 'Too many wrong desk codes. Wait 10 minutes.' });
    }
    req.session.desk_tries = tries;
    return res.status(401).json({ error: 'That is not the desk code. Ask the returning officer.' });
  }

  delete req.session.desk_tries;
  // A desk is never also signed in as the officer: voters use it next.
  dropAdmin(req);
  clearVoter(req);
  await regenerateKeep(req);
  req.session.desk_election = Number(target.id);
  req.session.desk = String(target.desk_epoch);
  return res.json({ desk: true, redirect: '/vote' });
});

/**
 * POST /api/desk/end {code} — the officer's button on the desk: end the desk
 * (a voter half-way through is signed out, nothing recorded) and go home.
 */
const end = asyncHandler(async (req, res) => {
  const nowSec = Math.floor(Date.now() / 1000);
  let tries = req.session.desk_tries || { count: 0, until: 0 };
  if ((tries.until || 0) > nowSec) {
    return res.status(429).json({ error: `Too many wrong desk codes. Wait ${Math.ceil((tries.until - nowSec) / 60)} minute(s).` });
  }
  if (!(await desk.isDesk(req))) {
    return res.json({ deskEnded: true, redirect: '/' }); // already a normal device
  }
  const code = req.body && typeof req.body.code === 'string' ? req.body.code : '';
  if (!(await desk.matches(code))) {
    tries.count = (tries.count || 0) + 1;
    if (tries.count >= 10) tries = { count: 0, until: nowSec + 600 };
    req.session.desk_tries = tries;
    return res.status(401).json({ error: 'That is not the desk code.' });
  }
  delete req.session.desk_tries;
  delete req.session.desk;
  delete req.session.desk_election;
  clearVoter(req);
  await regenerateKeep(req);
  return res.json({ deskEnded: true, flash: [flash('This device is no longer a voting desk.', 'info')], redirect: '/' });
});

/* ------------------------------------------------------------ officer */

const adminState = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ code: await desk.getCode(), required: await desk.required() });
});

const regenerate = asyncHandler(async (req, res) => {
  const code = await desk.regenerate();
  res.json({ code, flash: [flash('New desk code issued. Every desk is locked until it is unlocked with the new code.')] });
});

const setRequired = asyncHandler(async (req, res) => {
  const on = String((req.body && req.body.required) ?? '1') === '0' ? '0' : '1';
  await elections.update(currentElectionId(), { desk_required: on === '1' ? 1 : 0 });
  res.json({ flash: [flash(on === '1'
    ? 'Votes are now accepted only on unlocked voting desks.'
    : 'Votes are now accepted on any device. Use this only for testing.')] });
});

module.exports = { state, unlock, end, adminState, regenerate, setRequired };
