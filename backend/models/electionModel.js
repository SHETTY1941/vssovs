'use strict';
/** Elections. */
const { rows, one, run, scalar } = require('./db');

const COLS = `id, name, description, mode, status, votes_per_voter, results_public, election_date,
  registration_starts_at, registration_ends_at, voting_starts_at, voting_ends_at,
  desk_code, desk_epoch, desk_required, created_by, created_at,
  UNIX_TIMESTAMP(voting_starts_at) AS starts_ts, UNIX_TIMESTAMP(voting_ends_at) AS ends_ts,
  UNIX_TIMESTAMP(registration_starts_at) AS reg_starts_ts, UNIX_TIMESTAMP(registration_ends_at) AS reg_ends_ts,
  UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS now_ts`;

const find = (id, conn) => one(`SELECT ${COLS} FROM elections WHERE id = ?`, [id], conn);
const list = () => rows(`SELECT ${COLS} FROM elections ORDER BY id DESC`);
const listByMode = (mode) => rows(`SELECT ${COLS} FROM elections WHERE mode = ? ORDER BY id DESC`, [mode]);
const findByDeskCode = (code) => one(`SELECT ${COLS} FROM elections WHERE desk_code = ? AND mode = 'local'`, [code]);

/** The election shown on the public home page and used by un-bound devices. */
async function defaultId() {
  const s = await one("SELECT svalue FROM settings WHERE skey = 'default_election_id'");
  if (s && (await scalar('SELECT COUNT(*) AS c FROM elections WHERE id = ?', [s.svalue])) > 0) return Number(s.svalue);
  const first = await one('SELECT MIN(id) AS id FROM elections');
  return first && first.id ? Number(first.id) : null;
}

const FIELDS = ['name', 'description', 'mode', 'status', 'votes_per_voter', 'results_public', 'election_date',
  'registration_starts_at', 'registration_ends_at', 'voting_starts_at', 'voting_ends_at',
  'desk_code', 'desk_epoch', 'desk_required'];

async function update(id, fields, conn) {
  const keys = Object.keys(fields).filter((k) => FIELDS.includes(k));
  if (!keys.length) return;
  await run(`UPDATE elections SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    [...keys.map((k) => fields[k]), id], conn);
}

async function create(fields, createdBy) {
  const keys = Object.keys(fields).filter((k) => FIELDS.includes(k));
  const r = await run(`INSERT INTO elections (${[...keys, 'created_by'].join(', ')}) VALUES (${[...keys, 'x'].map(() => '?').join(', ')})`,
    [...keys.map((k) => fields[k]), createdBy || null]);
  return r.insertId;
}

module.exports = { find, list, listByMode, findByDeskCode, defaultId, update, create };
