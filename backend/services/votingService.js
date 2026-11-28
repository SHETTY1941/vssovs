'use strict';
/**
 * Records a ballot (castvote.php).
 *
 * Everything happens inside one transaction with the voter's row locked, so
 * two tabs, a double tap, a refresh or six devices sharing one card cannot
 * produce two ballots. The ballot rows carry no reference to the voter.
 */
const { transaction } = require('../models/db');
const { phpInt, mysqlNow } = require('../utils/helpers');
const { currentElectionId } = require('../utils/electionContext');

/** A refusal whose message is safe to show the voter (PHP's RuntimeException). */
class BallotRefused extends Error {}

/** The marks as submitted → unique positive integer IDs, like the PHP code. */
function normaliseChoices(raw) {
  const list = raw === undefined || raw === null ? [] : Array.isArray(raw) ? raw : [raw];
  const ints = list.map((v) => (typeof v === 'object' ? 0 : phpInt(v)));
  return [...new Set(ints)].filter((id) => id > 0);
}

/**
 * Cast the ballot for the voter identified by `voterid`.
 * Resolves with the number of marks recorded.
 * Rejects with BallotRefused (business rule) or a database error.
 */
async function castBallot(voterid, chosen) {
  const electionId = currentElectionId();
  return transaction(async (conn) => {
    /* Lock this voter's row for the rest of the transaction. A second
       request has to wait here, and will then see isvoted = 1. */
    const [vr] = await conn.execute('SELECT id, isvoted FROM voters WHERE election_id = ? AND voterid = ? FOR UPDATE', [electionId, voterid]);
    const voter = vr[0];
    if (!voter) {
      throw new BallotRefused('You are no longer on the electoral roll. Please see the officer at the desk.');
    }
    if (Number(voter.isvoted) === 1) {
      throw new BallotRefused('A vote has already been recorded for you.');
    }

    /* Confirm every marked candidate really is standing. */
    const placeholders = chosen.map(() => '?').join(',');
    const [cr] = await conn.execute(`SELECT id FROM candidates WHERE election_id = ? AND id IN (${placeholders})`, [electionId, ...chosen]);
    const valid = cr.map((r) => Number(r.id));
    if (valid.length !== chosen.length) {
      throw new BallotRefused('One of the candidates you marked is no longer standing. Nothing was recorded.');
    }

    /* Drop a ballot in the box for each mark, and bump the running total. */
    const now = mysqlNow();
    for (const candidateId of valid) {
      await conn.execute('INSERT INTO ballots (election_id, candidate_id, cast_at) VALUES (?, ?, ?)', [electionId, candidateId, now]);
      await conn.execute('UPDATE candidates SET votes = votes + 1 WHERE id = ? AND election_id = ?', [candidateId, electionId]);
    }

    /* Mark the register. */
    await conn.execute('UPDATE voters SET isvoted = 1 WHERE id = ?', [voter.id]);
    return valid.length;
  });
}

module.exports = { castBallot, normaliseChoices, BallotRefused };
