'use strict';
/** The electoral roll. Every query is parameterised. */
const { rows, one, scalar, run } = require('./db');

const total = () => scalar('SELECT COUNT(*) AS c FROM voters');
const votedCount = () => scalar('SELECT COUNT(*) AS c FROM voters WHERE isvoted = 1');

const findById = (id) => one('SELECT * FROM voters WHERE id = ?', [id]);
const findByToken = (token) =>
  one('SELECT id, voterid, name, isvoted FROM voters WHERE qr_token = ? LIMIT 1', [token]);
const findByVoterId = (voterid) =>
  one('SELECT id, voterid, name, isvoted FROM voters WHERE voterid = ? LIMIT 1', [voterid]);
const existsVoterId = async (voterid) =>
  (await scalar('SELECT COUNT(*) AS c FROM voters WHERE voterid = ?', [voterid])) > 0;

const insert = (v, conn) =>
  run(
    `INSERT INTO voters (voterid, name, gender, email, phone, qr_token, isvoted, name_local)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [v.voterid, v.name, v.gender, v.email, v.phone, v.token, v.name_local || null],
    conn
  );

const update = (id, v) =>
  run('UPDATE voters SET voterid = ?, name = ?, gender = ?, email = ?, phone = ?, name_local = ? WHERE id = ?',
    [v.voterid, v.name, v.gender, v.email, v.phone, v.name_local || null, id]);

const remove = (id) => run('DELETE FROM voters WHERE id = ?', [id]);
const setToken = (id, token) => run('UPDATE voters SET qr_token = ? WHERE id = ?', [token, id]);

/** Search + page, ordered by name, 50 a page — as managevoter.php did. */
async function list({ q, limit, offset }) {
  if (q !== '') {
    const like = `%${q}%`;
    const where = 'voterid LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ?';
    const t = await scalar(`SELECT COUNT(*) AS c FROM voters WHERE ${where}`, [like, like, like, like]);
    const r = await rows(
      `SELECT * FROM voters WHERE ${where} ORDER BY name LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
      [like, like, like, like]
    );
    return { total: t, voters: r };
  }
  const t = await total();
  const r = await rows(`SELECT * FROM voters ORDER BY name LIMIT ${Number(limit)} OFFSET ${Number(offset)}`);
  return { total: t, voters: r };
}

const forCards = () => rows('SELECT voterid, name, name_local, gender, qr_token, isvoted FROM voters ORDER BY name');
const allIds = () => rows('SELECT id FROM voters');

module.exports = {
  total, votedCount, findById, findByToken, findByVoterId, existsVoterId,
  insert, update, remove, setToken, list, forCards, allIds,
};
