'use strict';
/** The officer's dashboard (admindashboard.php): stage, turnout, seats, publish, clear. */
const elections = require('../models/electionModel');
const { currentElectionId } = require('../utils/electionContext');
const voters = require('../models/voterModel');
const candidates = require('../models/candidateModel');
const ballots = require('../models/ballotModel');
const election = require('../services/electionService');
const { transaction } = require('../models/db');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt, phpRound, str } = require('../utils/helpers');

const overview = asyncHandler(async (req, res) => {
  const totalVoters = await voters.total();
  const votedCount = await voters.votedCount();
  const status = await election.status();
  res.json({
    adminName: req.session.admin_name || 'admin',
    totalVoters,
    votedCount,
    candidates: await candidates.count(),
    ballots: await ballots.count(),
    turnout: totalVoters > 0 ? phpRound((votedCount / totalVoters) * 100) : 0,
    status,
    statusLabel: election.statusLabel(status),
    votesPerVoter: await election.votesPerVoter(),
    resultsPublic: (await election.resultsPublic()) ? '1' : '0',
    election: await (async () => { const e = await election.current(); return { id: e.id, name: e.name, mode: e.mode }; })(),
  });
});

/** Open, close, or return to setup. Opening needs candidates and voters. */
const setStatus = asyncHandler(async (req, res) => {
  const next = str(req.body && req.body.election_status);
  if (!election.STATUSES.includes(next)) {
    return res.status(422).json({ flash: [flash('Unknown election status.', 'error')] });
  }
  const candidateCount = await candidates.count();
  const voterCount = await voters.total();
  if (next === 'open' && candidateCount === 0) {
    return res.status(422).json({ flash: [flash('Add at least one candidate before opening the ballot.', 'error')] });
  }
  if (next === 'open' && voterCount === 0) {
    return res.status(422).json({ flash: [flash('The electoral roll is empty. Add voters before opening the ballot.', 'error')] });
  }
  await elections.update(currentElectionId(), { status: next });
  const msg = next === 'open' ? 'Voting is now open.'
    : next === 'closed' ? 'Voting is now closed.'
      : 'The election is back in setup mode.';
  return res.json({ flash: [flash(msg)] });
});

/** Choices per voter, clamped to 1–20. */
const setSeats = asyncHandler(async (req, res) => {
  const raw = req.body && req.body.votes_per_voter;
  const n = Math.max(1, Math.min(20, phpInt(raw === undefined ? 1 : raw)));
  await elections.update(currentElectionId(), { votes_per_voter: n });
  res.json({ flash: [flash(n === 1 ? 'Each voter now chooses one candidate.' : `Each voter may now choose up to ${n} candidates.`)] });
});

const setPublish = asyncHandler(async (req, res) => {
  const on = String((req.body && req.body.results_public) ?? '0') === '1' ? '1' : '0';
  await elections.update(currentElectionId(), { results_public: on === '1' ? 1 : 0 });
  res.json({ flash: [flash(on === '1' ? 'Results are now public.' : 'Results are hidden from the public.')] });
});

/** Clear the count for a rerun: one transaction, typed confirmation. */
const reset = asyncHandler(async (req, res) => {
  if (str(req.body && req.body.confirm).toUpperCase() !== 'RESET') {
    return res.status(422).json({ flash: [flash('Type RESET in the box to clear the count.', 'error')] });
  }
  try {
    await transaction(async (conn) => {
      const id = currentElectionId();
      await conn.execute('DELETE FROM ballots WHERE election_id = ?', [id]);
      await conn.execute('UPDATE candidates SET votes = 0 WHERE election_id = ?', [id]);
      await conn.execute('UPDATE voters SET isvoted = 0 WHERE election_id = ?', [id]);
      await elections.update(id, { status: 'setup' }, conn);
    });
  } catch (err) {
    if (!err.sqlMessage) throw err;
    return res.status(500).json({ flash: [flash(`Could not clear the count: ${err.sqlMessage}`, 'error')] });
  }
  return res.json({ flash: [flash('The count is cleared and every voter can vote again.')] });
});

module.exports = { overview, setStatus, setSeats, setPublish, reset };
