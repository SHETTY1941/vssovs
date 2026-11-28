'use strict';
/**
 * Access control for officers and desk assistants.
 *
 * Every officer request re-reads the account, so deactivating someone,
 * changing their role or resetting their password takes effect at once, and
 * a password change signs that account out of every other browser
 * (session_version). Officer sessions also end after ADMIN_SESSION_HOURS.
 */
const config = require('../config');
const { one } = require('../models/db');

/** super_admin: everything (what 'officer' was before v3) · officer: election officer · assistant: desk assistant */
const ROLES = ['super_admin', 'officer', 'assistant'];

/** Quick check of the session flags only (no database read). */
function isAdmin(req) {
  return Boolean(req.session && req.session.admin_logged_in);
}

function dropAdmin(req) {
  for (const k of ['admin_logged_in', 'admin_name', 'admin_id', 'admin_role', 'admin_sv', 'admin_since']) delete req.session[k];
}

/** The signed-in account, verified against the database, or null. */
async function currentAdmin(req) {
  if (!isAdmin(req) || !req.session.admin_id) return null;
  if (req.session.admin_since && Date.now() - req.session.admin_since > config.adminSessionHours * 3600 * 1000) {
    dropAdmin(req);
    return null;
  }
  const a = await one(
    'SELECT id, name, role, active, must_change_password, session_version FROM admin WHERE id = ?',
    [req.session.admin_id]
  );
  if (!a || Number(a.active) !== 1 || Number(a.session_version) !== Number(req.session.admin_sv || 1)) {
    dropAdmin(req);
    return null;
  }
  req.session.admin_role = a.role;
  req.session.admin_name = a.name;
  return { id: Number(a.id), name: a.name, role: a.role, mustChange: Number(a.must_change_password) === 1 };
}

/** Officer or assistant, signed in. A forced password change blocks everything else. */
function requireAdmin(req, res, next) {
  currentAdmin(req).then((admin) => {
    if (!admin) return res.status(401).json({ code: 'AUTH', redirect: '/admin/login' });
    req.admin = admin;
    const allowed = ['/account', '/account/password'];
    if (admin.mustChange && !allowed.includes(req.path)) {
      return res.status(403).json({
        code: 'MUST_CHANGE_PASSWORD',
        flash: [{ message: 'Choose a new password before you continue.', type: 'info' }],
        redirect: '/admin/account',
      });
    }
    return next();
  }, next);
}

/** Only these roles may continue (use after requireAdmin). */
function requireRole(...roles) {
  return (req, res, next) => {
    if (req.admin && roles.includes(req.admin.role)) return next();
    return res.status(403).json({
      code: 'FORBIDDEN',
      flash: [{ message: roles.includes('officer') ? 'Only an election officer can do that.' : 'Only a super admin can do that.', type: 'error' }],
    });
  };
}

/** Voter-only routes: without a signed-in card, back to the sign-in screen. */
function requireVoter(req, res, next) {
  if (!req.session || !req.session.voterid) {
    return res.status(401).json({ code: 'VOTER_AUTH', redirect: '/vote' });
  }
  return next();
}

module.exports = { ROLES, isAdmin, currentAdmin, dropAdmin, requireAdmin, requireRole, requireVoter };
