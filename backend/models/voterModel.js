'use strict';
/**
 * The electoral roll of the election in context (LOCAL elections).
 * Every query is parameterised and scoped to that election; ids sent by the
 * client are only ever used together with the election id (no IDOR).
 */
const { rows, one, scalar, run } = require('./db');
const { currentElectionId: E } = require('../utils/electionContext');

const total = () => scalar('SELECT COUNT(*) AS c FROM voters WHERE election_id = ?', [E()]);
const votedCount = () => scalar('SELECT COUNT(*) AS c FROM voters WHERE election_id = ? AND isvoted = 1', [E()]);

const findById = (id) => one('SELECT * FROM voters WHERE id = ? AND election_id = ?', [id, E()]);
/** Access codes are unique across all elections: the card says which election it belongs to. */
const findByToken = (token) =>
  one('SELECT id, voterid, name, isvoted, election_id FROM voters WHERE qr_token = ? LIMIT 1', [token]);
const findByVoterId = (voterid) =>
  one('SELECT id, voterid, name, isvoted FROM voters WHERE election_id = ? AND voterid = ? LIMIT 1', [E(), voterid]);
const existsVoterId = async (voterid) =>
  (await scalar('SELECT COUNT(*) AS c FROM voters WHERE election_id = ? AND voterid = ?', [E(), voterid])) > 0;

const insert = (v, conn) =>
  run(
    `INSERT INTO voters (election_id, voterid, name, gender, email, phone, qr_token, isvoted, name_local)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [E(), v.voterid, v.name, v.gender, v.email, v.phone, v.token, v.name_local || null],
    conn
  );

const update = (id, v) =>
  run('UPDATE voters SET voterid = ?, name = ?, gender = ?, email = ?, phone = ?, name_local = ? WHERE id = ? AND election_id = ?',
    [v.voterid, v.name, v.gender, v.email, v.phone, v.name_local || null, id, E()]);

const remove = (id) => run('DELETE FROM voters WHERE id = ? AND election_id = ?', [id, E()]);
const setToken = (id, token) => run('UPDATE voters SET qr_token = ? WHERE id = ? AND election_id = ?', [token, id, E()]);

/** Search + page, ordered by name, 50 a page — as managevoter.php did. */
async function list({ q, limit, offset }) {
  if (q !== '') {
    const like = `%${q}%`;
    const where = 'election_id = ? AND (voterid LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ?)';
    const params = [E(), like, like, like, like];
    const t = await scalar(`SELECT COUNT(*) AS c FROM voters WHERE ${where}`, params);
    const r = await rows(`SELECT * FROM voters WHERE ${where} ORDER BY name LIMIT ${Number(limit)} OFFSET ${Number(offset)}`, params);
    return { total: t, voters: r };
  }
  const t = await total();
  const r = await rows(`SELECT * FROM voters WHERE election_id = ? ORDER BY name LIMIT ${Number(limit)} OFFSET ${Number(offset)}`, [E()]);
  return { total: t, voters: r };
}

const forCards = () => rows('SELECT voterid, name, name_local, gender, qr_token, isvoted FROM voters WHERE election_id = ? ORDER BY name', [E()]);
const allIds = () => rows('SELECT id FROM voters WHERE election_id = ?', [E()]);

module.exports = {
  total, votedCount, findById, findByToken, findByVoterId, existsVoterId,
  insert, update, remove, setToken, list, forCards, allIds,
};
