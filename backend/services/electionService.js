'use strict';
/**
 * Election state for the election in the request's context.
 * LOCAL: status is set by hand (setup → open → closed), as before.
 * ONLINE: status 'open' means published; votes are accepted only while the
 * server's UTC clock is inside the voting window, and after the window the
 * election counts as closed for every purpose.
 */
const elections = require('../models/electionModel');
const voters = require('../models/voterModel');
const { currentElectionId, cache } = require('../utils/electionContext');
const { phpRound } = require('../utils/helpers');

const STATUSES = ['setup', 'open', 'closed'];

/** The current election's row (memoised for the request). */
async function current() {
  const c = cache();
  const id = currentElectionId();
  if (!c.election || c.election.id !== id) {
    const row = await elections.find(id);
    if (!row) throw Object.assign(new Error(`Election ${id} not found`), { code: 'NO_ELECTION' });
    c.election = { ...row, id: Number(row.id) };
  }
  return c.election;
}

function forget() { delete cache().election; }

/** Effective status. ONLINE adds 'scheduled' (published, not started yet). */
function effectiveStatus(e) {
  if (e.mode !== 'online') return e.status;
  if (e.status !== 'open') return e.status;
  const now = Number(e.now_ts);
  if (e.starts_ts && now < Number(e.starts_ts)) return 'scheduled';
  if (e.ends_ts && now >= Number(e.ends_ts)) return 'closed';
  return 'open';
}

/** setup | open | closed (| scheduled for online) */
async function status() {
  return effectiveStatus(await current());
}

function statusLabel(s) {
  if (s === 'open') return 'Voting open';
  if (s === 'closed') return 'Voting closed';
  if (s === 'scheduled') return 'Voting scheduled';
  return 'Not started';
}

async function votesPerVoter() {
  return Math.max(1, Number((await current()).votes_per_voter) || 1);
}

async function resultsPublic() {
  return Number((await current()).results_public) === 1;
}

async function mode() {
  return (await current()).mode;
}

async function turnout() {
  const totalVoters = await voters.total();
  const votedCount = await voters.votedCount();
  const pct = totalVoters > 0 ? phpRound((votedCount / totalVoters) * 100) : 0;
  return { totalVoters, votedCount, turnout: pct };
}

module.exports = { STATUSES, current, forget, effectiveStatus, status, statusLabel, votesPerVoter, resultsPublic, mode, turnout };
