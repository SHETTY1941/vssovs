'use strict';
/**
 * Voting desks, per LOCAL election.
 *
 * Each LOCAL election has its own desk code (unique across elections), so
 * the code also tells the device which election it serves. A desk is a
 * browser session holding { desk_election, desk (epoch) }; issuing a new
 * code bumps the epoch and locks every desk of that election at once.
 */
const elections = require('../models/electionModel');
const election = require('../services/electionService');
const { randomCode } = require('../utils/helpers');
const { currentElectionId } = require('../utils/electionContext');

const norm = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const newCode = () => `DESK-${randomCode(8)}`;

/** Normalised input → the stored form 'DESK-XXXXXXXX', or null. */
function canonical(input) {
  const n = norm(input);
  return /^DESK[2-9A-HJ-NP-Z]{8}$/.test(n) ? `DESK-${n.slice(4)}` : null;
}

async function setCode(id, epochBump) {
  for (let attempt = 0; ; attempt++) {
    const code = newCode();
    try {
      const e = await elections.find(id);
      await elections.update(id, { desk_code: code, ...(epochBump ? { desk_epoch: Number(e.desk_epoch) + 1 } : {}) });
      election.forget();
      return code;
    } catch (err) {
      if (err.errno !== 1062 || attempt >= 5) throw err; // retry a rare collision with another election
    }
  }
}

/** The current election's desk code, created on first use. */
async function getCode() {
  const e = await election.current();
  return e.desk_code || setCode(e.id, false);
}

async function regenerate() {
  return setCode(currentElectionId(), true);
}

/** The LOCAL election whose desk code this is, or null. */
async function electionForCode(input) {
  const code = canonical(input);
  return code ? elections.findByDeskCode(code) : null;
}

/** Does this code belong to the election in context? */
async function matches(input) {
  const e = await election.current();
  return Boolean(e.desk_code) && canonical(input) === e.desk_code;
}

async function required() {
  return Number((await election.current()).desk_required) === 1;
}

async function epoch() {
  return String(Math.max(1, Number((await election.current()).desk_epoch) || 1));
}

/** Is this browser an unlocked desk of the election in context, with its current code? */
async function isDesk(req) {
  if (!req.session || !req.session.desk || Number(req.session.desk_election) !== currentElectionId()) return false;
  return String(req.session.desk) === (await epoch());
}

/** May this session take LOCAL votes for the election in context? */
async function mayVote(req) {
  if ((await election.mode()) !== 'local') return false; // online elections never use desks
  return !(await required()) || isDesk(req);
}

module.exports = { getCode, regenerate, matches, electionForCode, required, epoch, isDesk, mayVote, norm, canonical };
