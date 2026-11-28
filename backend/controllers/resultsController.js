'use strict';
/** The count (results.php). Private to the officer until published. */
const candidates = require('../models/candidateModel');
const ballots = require('../models/ballotModel');
const election = require('../services/electionService');
const { currentAdmin } = require('../middleware/auth');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt, phpRound } = require('../utils/helpers');
const { currentElectionId } = require('../utils/electionContext');

async function onlineTurnout() {
  const { scalar } = require('../models/db');
  const id = currentElectionId();
  const totalVoters = await scalar("SELECT COUNT(*) AS c FROM election_registrations WHERE election_id = ? AND status = 'approved'", [id]);
  const votedCount = await scalar('SELECT COUNT(*) AS c FROM online_participation WHERE election_id = ?', [id]);
  return { totalVoters, votedCount, turnout: totalVoters > 0 ? phpRound((votedCount / totalVoters) * 100) : 0 };
}

const results = asyncHandler(async (req, res) => {
  // Only the returning officer sees the count before it is published;
  // desk assistants see it once it is public, like everyone else.
  const who = await currentAdmin(req);
  const admin = Boolean(who && ['super_admin', 'officer'].includes(who.role) && !who.mustChange);
  if (!(await election.resultsPublic()) && !admin) {
    return res.status(403).json({
      flash: [flash('Results have not been published yet.', 'info')],
      redirect: '/admin/login',
    });
  }

  const online = (await election.mode()) === 'online';
  if (online && (await election.status()) !== 'closed') {
    // Live totals plus "who has just voted" would reveal individual choices.
    return res.status(403).json({ code: 'SEALED', flash: [flash('Results of an online election are sealed until voting has ended.', 'info')] });
  }

  const limit = req.query.limit !== undefined ? Math.max(1, Math.min(100, phpInt(req.query.limit))) : 100;
  const rows = online ? await candidates.onlineResults(limit) : await candidates.results(limit);
  const { totalVoters, votedCount, turnout } = online ? await onlineTurnout() : await election.turnout();
  const totalMarks = online ? await ballots.onlineCount() : await ballots.count();
  const topVotes = rows.length ? Number(rows[0].votes) : 0;

  /* Rank with ties sharing a place. */
  let place = 0;
  let seen = 0;
  let last = null;
  const ranked = rows.map((r) => {
    const votes = Number(r.votes);
    seen += 1;
    if (votes !== last) { place = seen; last = votes; }
    return {
      rank: place,
      voterid: r.voterid,
      name: r.name,
      // Phone numbers are for the officer's eyes only.
      ...(admin ? { phone: r.phone } : {}),
      photoUrl: r.photo ? `/uploads/${encodeURIComponent(r.photo)}` : null,
      votes,
      width: topVotes > 0 ? phpRound((votes / topVotes) * 100) : 0,
      share: totalMarks > 0 ? phpRound((votes / totalMarks) * 100, 1) : 0,
      lead: place === 1 && votes > 0,
    };
  });

  const tiedAtTop = ranked.filter((r) => r.rank === 1).length;
  const status = await election.status();

  res.set('Cache-Control', 'no-store');
  return res.json({
    status,
    mode: online ? 'online' : 'local',
    election: { id: currentElectionId(), name: (await election.current()).name },
    isAdmin: admin,
    limit,
    totalVoters,
    votedCount,
    turnout,
    totalMarks,
    didNotVote: totalVoters - votedCount,
    topVotes,
    tiedAtTop: topVotes > 0 && tiedAtTop > 1 ? tiedAtTop : 0,
    rows: ranked,
  });
});

module.exports = { results };
