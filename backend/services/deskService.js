'use strict';
/**
 * Voting desks.
 *
 * The officer has a desk code (text and QR). Entering it on a device makes
 * that browser session a voting desk; only desks can take votes, so a voter
 * who sees the address cannot vote from their own phone. Showing the same
 * code at the desk's sign-in screen turns the device back into a normal one.
 * Issuing a new code locks every desk at once (the "epoch" changes).
 */
const crypto = require('crypto');
const settings = require('../models/settingModel');
const { randomCode, phpInt } = require('../utils/helpers');

const norm = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const newCode = () => `DESK-${randomCode(8)}`;

async function getCode() {
  let code = await settings.get('desk_code', '');
  if (!code) {
    code = newCode();
    await settings.set('desk_code', code);
    if (!(await settings.get('desk_epoch', ''))) await settings.set('desk_epoch', '1');
  }
  return code;
}

async function regenerate() {
  const code = newCode();
  const epoch = Math.max(1, phpInt(await settings.get('desk_epoch', '1'))) + 1;
  await settings.set('desk_code', code);
  await settings.set('desk_epoch', String(epoch));
  return code;
}

/** Constant-time comparison, ignoring spaces, dashes and case. */
async function matches(input) {
  const code = await settings.get('desk_code', '');
  if (!code || !input) return false;
  const a = Buffer.from(norm(input));
  const b = Buffer.from(norm(code));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function required() {
  return (await settings.get('desk_required', '1')) !== '0';
}

async function epoch() {
  return String(Math.max(1, phpInt(await settings.get('desk_epoch', '1'))));
}

/** Is this browser session an unlocked desk (with the current code)? */
async function isDesk(req) {
  if (!req.session || !req.session.desk) return false;
  return String(req.session.desk) === (await epoch());
}

/** May this session take votes? */
async function mayVote(req) {
  return !(await required()) || isDesk(req);
}

module.exports = { getCode, regenerate, matches, required, epoch, isDesk, mayVote, norm };
