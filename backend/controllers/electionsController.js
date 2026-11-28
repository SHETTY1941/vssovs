'use strict';
/** Elections: list them and choose the working election (full management follows). */
const elections = require('../models/electionModel');
const election = require('../services/electionService');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt } = require('../utils/helpers');

function present(e) {
  return {
    id: Number(e.id), name: e.name, description: e.description, mode: e.mode,
    status: election.effectiveStatus(e), votesPerVoter: Number(e.votes_per_voter),
    resultsPublic: Number(e.results_public) === 1, electionDate: e.election_date,
    registrationStartsAt: e.registration_starts_at, registrationEndsAt: e.registration_ends_at,
    votingStartsAt: e.voting_starts_at, votingEndsAt: e.voting_ends_at, createdAt: e.created_at,
  };
}

const list = asyncHandler(async (req, res) => {
  const current = await election.current();
  res.json({ working: current.id, elections: (await elections.list()).map(present) });
});

const select = asyncHandler(async (req, res) => {
  const e = await elections.find(phpInt(req.params.id));
  if (!e) return res.status(404).json({ flash: [flash('That election does not exist.', 'error')] });
  req.session.admin_election_id = Number(e.id);
  return res.json({ working: Number(e.id), flash: [flash(`Now working on “${e.name}”.`)] });
});

module.exports = { list, select, present };
