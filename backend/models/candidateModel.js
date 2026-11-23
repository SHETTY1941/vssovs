'use strict';
/** People standing for election. */
const { rows, one, scalar, run } = require('./db');

const count = () => scalar('SELECT COUNT(*) AS c FROM candidates');
const findById = (id) => one('SELECT * FROM candidates WHERE id = ?', [id]);
const listByName = () => rows('SELECT * FROM candidates ORDER BY name');
const ballotList = () => rows('SELECT id, voterid, name, gender, photo FROM candidates ORDER BY name');

const insert = (c) =>
  run(`INSERT INTO candidates (voterid, name, email, phone, gender, photo, votes)
       VALUES (?, ?, ?, ?, ?, ?, 0)`,
  [c.voterid, c.name, c.email, c.phone, c.gender, c.photo]);

function update(id, c) {
  if (c.photo !== null) {
    return run('UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=?, photo=? WHERE id=?',
      [c.voterid, c.name, c.email, c.phone, c.gender, c.photo, id]);
  }
  return run('UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=? WHERE id=?',
    [c.voterid, c.name, c.email, c.phone, c.gender, id]);
}

const remove = (id) => run('DELETE FROM candidates WHERE id = ?', [id]);

/** The count, highest first, ties broken by name. */
const results = (limit) =>
  rows(`SELECT id, voterid, name, phone, photo, votes FROM candidates
        ORDER BY votes DESC, name ASC LIMIT ${Number(limit)}`);

module.exports = { count, findById, listByName, ballotList, insert, update, remove, results };
