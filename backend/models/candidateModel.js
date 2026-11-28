'use strict';
/** People standing in the election in context. */
const { rows, one, scalar, run } = require('./db');
const { currentElectionId: E } = require('../utils/electionContext');

const count = () => scalar('SELECT COUNT(*) AS c FROM candidates WHERE election_id = ?', [E()]);
const findById = (id) => one('SELECT * FROM candidates WHERE id = ? AND election_id = ?', [id, E()]);
const listByName = () => rows('SELECT * FROM candidates WHERE election_id = ? ORDER BY name', [E()]);
const ballotList = () => rows('SELECT id, voterid, name, gender, photo FROM candidates WHERE election_id = ? ORDER BY name', [E()]);

const insert = (c) =>
  run(`INSERT INTO candidates (election_id, voterid, name, email, phone, gender, photo, votes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
  [E(), c.voterid, c.name, c.email, c.phone, c.gender, c.photo]);

function update(id, c) {
  if (c.photo !== null) {
    return run('UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=?, photo=? WHERE id=? AND election_id=?',
      [c.voterid, c.name, c.email, c.phone, c.gender, c.photo, id, E()]);
  }
  return run('UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=? WHERE id=? AND election_id=?',
    [c.voterid, c.name, c.email, c.phone, c.gender, id, E()]);
}

const remove = (id) => run('DELETE FROM candidates WHERE id = ? AND election_id = ?', [id, E()]);

/** LOCAL: the count, highest first, ties broken by name (running totals, as before). */
const results = (limit) =>
  rows(`SELECT id, voterid, name, phone, photo, votes FROM candidates WHERE election_id = ?
        ORDER BY votes DESC, name ASC LIMIT ${Number(limit)}`, [E()]);

/** ONLINE: counted only from the online ballot box. */
const onlineResults = (limit) =>
  rows(`SELECT c.id, c.voterid, c.name, c.phone, c.photo, COUNT(b.id) AS votes
        FROM candidates c LEFT JOIN online_ballots b ON b.candidate_id = c.id AND b.election_id = c.election_id
        WHERE c.election_id = ? GROUP BY c.id, c.voterid, c.name, c.phone, c.photo
        ORDER BY votes DESC, c.name ASC LIMIT ${Number(limit)}`, [E()]);

module.exports = { count, findById, listByName, ballotList, insert, update, remove, results, onlineResults };
