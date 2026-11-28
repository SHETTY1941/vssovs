'use strict';
/** Officer accounts: your own password, and (returning officer only) everyone's accounts. */
const bcrypt = require('bcryptjs');
const { rows, one, run } = require('../models/db');
const passwords = require('../services/passwordService');
const { ROLES } = require('../middleware/auth');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt, str } = require('../utils/helpers');

const USERNAME = /^[A-Za-z0-9._-]{3,50}$/;

/* --------------------------------------------------------- my account */

const account = asyncHandler(async (req, res) => {
  res.json({ name: req.admin.name, role: req.admin.role, mustChange: req.admin.mustChange });
});

const changePassword = asyncHandler(async (req, res) => {
  const b = req.body || {};
  const current = typeof b.current === 'string' ? b.current : '';
  const next = typeof b.password === 'string' ? b.password : '';
  const row = await one('SELECT password, session_version FROM admin WHERE id = ?', [req.admin.id]);
  if (!(await bcrypt.compare(current, row.password))) {
    return res.status(422).json({ flash: [flash('Your current password is not right.', 'error')] });
  }
  const problems = passwords.check(next, req.admin.name);
  if (next !== b.confirm) problems.push('The two new passwords do not match.');
  if (next === current) problems.push('Choose a password different from the current one.');
  if (problems.length) return res.status(422).json({ flash: problems.map((p) => flash(p, 'error')) });

  const sv = Number(row.session_version) + 1;
  await run('UPDATE admin SET password = ?, must_change_password = 0, session_version = ? WHERE id = ?',
    [await passwords.hash(next), sv, req.admin.id]);
  req.session.admin_sv = sv; // this browser stays signed in; every other one is signed out
  return res.json({ flash: [flash('Password changed. You have been signed out everywhere else.')] });
});

/* ------------------------------------------------- managing accounts */

const list = asyncHandler(async (req, res) => {
  const r = await rows(`SELECT id, name, role, active, must_change_password, last_login_at, created_at,
                               (locked_until IS NOT NULL AND locked_until > UTC_TIMESTAMP()) AS locked
                        FROM admin ORDER BY role, name`);
  res.json({
    me: req.admin.id,
    officers: r.map((a) => ({
      id: Number(a.id), name: a.name, role: a.role, active: Number(a.active) === 1,
      mustChange: Number(a.must_change_password) === 1, locked: Number(a.locked) === 1,
      lastLogin: a.last_login_at, created: a.created_at,
    })),
  });
});

async function activeOfficers() {
  return Number((await one("SELECT COUNT(*) AS c FROM admin WHERE role = 'super_admin' AND active = 1")).c);
}

const create = asyncHandler(async (req, res) => {
  const username = str(req.body && req.body.username);
  const role = ROLES.includes(req.body && req.body.role) ? req.body.role : 'assistant';
  if (!USERNAME.test(username)) {
    return res.status(422).json({ flash: [flash('Usernames are 3–50 letters, numbers, dots, dashes or underscores.', 'error')] });
  }
  const temp = passwords.temporary();
  try {
    await run('INSERT INTO admin (name, password, role, must_change_password) VALUES (?, ?, ?, 1)',
      [username, await passwords.hash(temp), role]);
  } catch (err) {
    if (err.errno === 1062) return res.status(409).json({ flash: [flash(`The username “${username}” is already taken.`, 'error')] });
    throw err;
  }
  return res.status(201).json({
    tempPassword: temp,
    flash: [flash(`Account “${username}” created. Give them the one-time password below; they choose their own at first sign-in.`)],
  });
});

async function target(req, res) {
  const id = phpInt(req.params.id);
  const a = await one('SELECT id, name, role, active, session_version FROM admin WHERE id = ?', [id]);
  if (!a) { res.status(404).json({ flash: [flash('That account no longer exists.', 'error')] }); return null; }
  return a;
}

const resetPassword = asyncHandler(async (req, res) => {
  const a = await target(req, res); if (!a) return undefined;
  if (Number(a.id) === req.admin.id) {
    return res.status(409).json({ flash: [flash('Change your own password under My account.', 'error')] });
  }
  const temp = passwords.temporary();
  await run(`UPDATE admin SET password = ?, must_change_password = 1, session_version = session_version + 1,
             failed_logins = 0, locked_until = NULL WHERE id = ?`, [await passwords.hash(temp), a.id]);
  return res.json({ tempPassword: temp, flash: [flash(`New one-time password for “${a.name}”. They are signed out everywhere.`)] });
});

const setRole = asyncHandler(async (req, res) => {
  const a = await target(req, res); if (!a) return undefined;
  const role = ROLES.includes(req.body && req.body.role) ? req.body.role : null;
  if (!role) return res.status(422).json({ flash: [flash('Unknown role.', 'error')] });
  if (Number(a.id) === req.admin.id) return res.status(409).json({ flash: [flash('You cannot change your own role.', 'error')] });
  if (a.role === 'super_admin' && role !== 'super_admin' && Number(a.active) === 1 && (await activeOfficers()) <= 1) {
    return res.status(409).json({ flash: [flash('There must always be at least one active super admin.', 'error')] });
  }
  await run('UPDATE admin SET role = ? WHERE id = ?', [role, a.id]);
  const label = { super_admin: 'a super admin', officer: 'an election officer', assistant: 'a desk assistant' }[role];
  return res.json({ flash: [flash(`“${a.name}” is now ${label}.`)] });
});

const setActive = asyncHandler(async (req, res) => {
  const a = await target(req, res); if (!a) return undefined;
  const active = String(req.body && req.body.active) === '1' ? 1 : 0;
  if (Number(a.id) === req.admin.id) return res.status(409).json({ flash: [flash('You cannot switch off your own account.', 'error')] });
  if (!active && a.role === 'super_admin' && (await activeOfficers()) <= 1) {
    return res.status(409).json({ flash: [flash('There must always be at least one active super admin.', 'error')] });
  }
  await run('UPDATE admin SET active = ?, session_version = session_version + 1 WHERE id = ?', [active, a.id]);
  return res.json({ flash: [flash(active ? `“${a.name}” can sign in again.` : `“${a.name}” is switched off and signed out.`)] });
});

module.exports = { account, changePassword, list, create, resetPassword, setRole, setActive };
