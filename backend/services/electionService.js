'use strict';
/** Election state helpers from functions.php. */
const settings = require('../models/settingModel');
const voters = require('../models/voterModel');
const { phpInt, phpRound } = require('../utils/helpers');

const STATUSES = ['setup', 'open', 'closed'];

/** setup | open | closed */
async function status() {
  return settings.get('election_status', 'setup');
}

function statusLabel(s) {
  if (s === 'open') return 'Voting open';
  if (s === 'closed') return 'Voting closed';
  return 'Not started';
}

async function votesPerVoter() {
  return Math.max(1, phpInt(await settings.get('votes_per_voter', '1')));
}

async function resultsPublic() {
  return (await settings.get('results_public')) === '1';
}

async function turnout() {
  const totalVoters = await voters.total();
  const votedCount = await voters.votedCount();
  const pct = totalVoters > 0 ? phpRound((votedCount / totalVoters) * 100) : 0;
  return { totalVoters, votedCount, turnout: pct };
}

module.exports = { STATUSES, status, statusLabel, votesPerVoter, resultsPublic, turnout };
