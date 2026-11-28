'use strict';
/**
 * The voter's path: sign in with the card, mark the ballot, cast it, see the
 * receipt (voterlogin.php, voterpanel.php, castvote.php, votesuccess.php,
 * leaveballot.php).
 */
const voters = require('../models/voterModel');
const candidates = require('../models/candidateModel');
const election = require('../services/electionService');
const { castBallot, normaliseChoices, BallotRefused } = require('../services/votingService');
const { regenerateKeep, clearVoter } = require('../utils/session');
const { asyncHandler, flash } = require('../utils/http');
const { initial } = require('../utils/helpers');
const desk = require('../services/deskService');
const { currentElectionId, withElection } = require('../utils/electionContext');

const NOT_DESK = 'Voting is only possible on the official voting desk. Please go to the polling desk.';
function notDesk(res) {
  return res.status(403).json({ code: 'NOT_DESK', flash: [flash(NOT_DESK, 'error')], redirect: '/vote' });
}

/** voterlogin.php (GET) */
const signinState = asyncHandler(async (req, res) => {
  const status = await election.status();
  const isDesk = await desk.isDesk(req);
  const deskRequired = await desk.required();
  /* Already identified and still eligible? Go straight to the ballot. */
  if (req.session.voterid && status === 'open' && (isDesk || !deskRequired)) {
    return res.json({ status, desk: isDesk, deskRequired, redirect: '/ballot' });
  }
  // No counts here: voters at the desk see only whether voting is open.
  return res.json({ status, desk: isDesk, deskRequired });
});

/** voterlogin.php (POST): the access code, not the voter ID, lets someone vote. */
const signin = asyncHandler(async (req, res) => {
  /* The officer shows the desk code here to turn the desk back into a normal device. */
  const typed = req.body && typeof req.body.code === 'string' ? req.body.code : '';
  if ((await desk.isDesk(req)) && (await desk.matches(typed))) {
    delete req.session.desk;
    delete req.session.desk_election;
    clearVoter(req);
    await regenerateKeep(req);
    return res.json({ deskEnded: true, flash: [flash('This device is no longer a voting desk.', 'info')], redirect: '/' });
  }

  /* Stop someone sitting at the desk guessing codes. */
  const nowSec = Math.floor(Date.now() / 1000);
  const tries = req.session.code_tries || { count: 0, until: 0 };
  if ((tries.until || 0) > nowSec) {
    return res.status(429).json({
      error: `Too many wrong codes. Wait ${Math.ceil((tries.until - nowSec) / 60)} minute(s), or see the officer at the desk.`,
    });
  }

  /* Access codes are unique across elections: the card says which election it is for. */
  const code = typed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const voter = code ? await voters.findByToken(code) : null;
  if (voter && req.session.desk && req.session.desk_election
      && Number(req.session.desk_election) !== Number(voter.election_id)) {
    return res.status(409).json({ error: 'This card is for a different election. Please see the officer at the desk.' });
  }
  const target = voter ? Number(voter.election_id) : currentElectionId();
  return withElection(target, () => signinFor(req, res, voter, tries, nowSec));
});

async function signinFor(req, res, voter, tries, nowSec) {
  if (!(await desk.mayVote(req))) return notDesk(res);

  const status = await election.status();
  if (status !== 'open') {
    return res.status(409).json({ status });
  }

  if (!voter) {
    tries.count = (tries.count || 0) + 1;
    let error;
    let httpStatus = 401;
    if (tries.count >= 10) {
      tries.count = 0;
      tries.until = nowSec + 600;
      error = 'Too many wrong codes. Wait 10 minutes, or see the officer at the desk.';
      httpStatus = 429;
    } else {
      error = 'That access code is not on the roll. Check the code printed on your card.';
    }
    req.session.code_tries = tries;
    return res.status(httpStatus).json({ error });
  }
  if (Number(voter.isvoted) === 1) {
    return res.status(409).json({ error: 'A vote has already been recorded for this card.' });
  }

  delete req.session.code_tries;
  await regenerateKeep(req);
  req.session.voterid = voter.voterid;
  req.session.voter_row = Number(voter.id);
  req.session.voter_name = voter.name;
  req.session.voter_election = Number(voter.election_id);
  return res.json({ redirect: '/ballot' });
}

/** voterpanel.php: the ballot paper, after re-reading the roll. */
const ballot = asyncHandler(async (req, res) => {
  if (!(await desk.mayVote(req))) { clearVoter(req); return notDesk(res); }
  if ((await election.status()) !== 'open') {
    clearVoter(req);
    return res.status(409).json({ flash: [flash('Voting is not open at the moment.', 'error')], redirect: '/' });
  }

  /* Re-read the roll rather than trusting the session — the officer may have
     changed something since this voter signed in. */
  const voter = await voters.findByVoterId(req.session.voterid);
  if (!voter) {
    clearVoter(req);
    return res.status(409).json({
      flash: [flash('That voter is no longer on the roll. Please see the officer at the desk.', 'error')],
      redirect: '/vote',
    });
  }
  if (Number(voter.isvoted) === 1) {
    clearVoter(req);
    return res.status(409).json({ flash: [flash('A vote has already been recorded for you.', 'error')], redirect: '/' });
  }

  const rows = await candidates.ballotList();
  res.set('Cache-Control', 'no-store');
  return res.json({
    voter: { name: voter.name, voterid: voter.voterid },
    maxChoices: await election.votesPerVoter(),
    candidates: rows.map((c) => ({
      id: Number(c.id),
      voterid: c.voterid,
      name: c.name,
      gender: c.gender,
      photoUrl: c.photo ? `/uploads/${encodeURIComponent(c.photo)}` : null,
      initial: initial(c.name),
    })),
  });
});

/** castvote.php */
const cast = asyncHandler(async (req, res) => {
  if (!(await desk.mayVote(req))) { clearVoter(req); return notDesk(res); }
  if ((await election.status()) !== 'open') {
    return res.status(409).json({
      flash: [flash('Voting closed before your ballot could be recorded. Please see the officer at the desk.', 'error')],
      redirect: '/',
    });
  }

  /* ------------------------------------------------- what did they choose? */
  const maxChoices = await election.votesPerVoter();
  const chosen = normaliseChoices(req.body ? req.body.candidate : undefined);

  if (chosen.length === 0) {
    return res.status(422).json({
      flash: [flash('No candidate was marked, so nothing was recorded. Please mark your ballot.', 'error')],
      redirect: '/ballot',
    });
  }
  if (chosen.length > maxChoices) {
    return res.status(422).json({
      flash: [flash('That is more candidates than you may choose. Nothing was recorded.', 'error')],
      redirect: '/ballot',
    });
  }

  /* --------------------------------------------------------- record it */
  try {
    await castBallot(req.session.voterid, chosen);
  } catch (err) {
    if (err instanceof BallotRefused) {
      clearVoter(req);
      return res.status(409).json({ flash: [flash(err.message, 'error')], redirect: '/' });
    }
    if (err.sqlMessage || err.errno) {
      return res.status(500).json({
        flash: [flash('Your ballot could not be recorded. Nothing was saved — please try again or see the officer at the desk.', 'error')],
        redirect: '/ballot',
      });
    }
    throw err;
  }

  /* -------------------------------------------------------------- done */
  clearVoter(req);
  await regenerateKeep(req); // the next person at this device starts clean
  // The confirmation says only that the vote is in: no name, no choices,
  // not even how many marks — the next person at the desk may be watching.
  req.session.vote_receipt = { recorded: true };
  return res.json({ redirect: '/vote-success' });
});

/** votesuccess.php — shown once, straight after a ballot is recorded. */
const receipt = (req, res) => {
  const r = req.session.vote_receipt;
  if (!r) return res.json({ redirect: '/' });
  delete req.session.vote_receipt;
  res.set('Cache-Control', 'no-store');
  return res.json({ receipt: r });
};

/** leaveballot.php — abandon an uncast ballot; no vote is recorded. */
const leave = asyncHandler(async (req, res) => {
  clearVoter(req);
  await regenerateKeep(req);
  res.json({ flash: [flash('Signed out. No vote was recorded.', 'info')], redirect: '/vote' });
});

module.exports = { signinState, signin, ballot, cast, receipt, leave };
