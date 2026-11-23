'use strict';
/** Access control (is_admin / require_admin / require_voter). */

function isAdmin(req) {
  return Boolean(req.session && req.session.admin_logged_in);
}

/** Admin-only routes: a stranger is sent to the sign-in page, as before. */
function requireAdmin(req, res, next) {
  if (!isAdmin(req)) {
    return res.status(401).json({ code: 'AUTH', redirect: '/admin/login' });
  }
  return next();
}

/** Voter-only routes: without a signed-in card, back to the sign-in screen. */
function requireVoter(req, res, next) {
  if (!req.session || !req.session.voterid) {
    return res.status(401).json({ code: 'VOTER_AUTH', redirect: '/vote' });
  }
  return next();
}

module.exports = { isAdmin, requireAdmin, requireVoter };
