'use strict';
/**
 * Puts the request's election into context (see utils/electionContext).
 *
 * Order: an explicit ?election= on public reads → the officer's working
 * election (admin routes) → the voter signed in at a desk → the desk's
 * election → the default election. Every id is checked to exist; whether the
 * caller may act on it is decided by the route's own checks.
 */
const elections = require('../models/electionModel');
const { withElection } = require('../utils/electionContext');
const { phpInt } = require('../utils/helpers');

async function exists(id) {
  return Boolean(id) && Boolean(await elections.find(id));
}

async function pick(req) {
  const admin = req.path.startsWith('/admin');
  const asked = phpInt(req.query && req.query.election);
  if (asked && req.method === 'GET' && !admin && (await exists(asked))) return asked;
  // Staff work on their chosen election everywhere, including results and the header.
  if ((admin || req.session.admin_logged_in) && (await exists(req.session.admin_election_id))) return Number(req.session.admin_election_id);
  if (!admin && (await exists(req.session.voter_election))) return Number(req.session.voter_election);
  if (!admin && (await exists(req.session.desk_election))) return Number(req.session.desk_election);
  return elections.defaultId();
}

module.exports = function resolveElection(req, res, next) {
  pick(req).then((id) => {
    if (!id) return next();
    return withElection(id, () => next());
  }, next);
};
