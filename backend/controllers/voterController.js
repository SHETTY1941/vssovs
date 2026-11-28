'use strict';
/** The electoral roll (managevoter.php): add, edit, delete, reissue a code, import, search. */
const voters = require('../models/voterModel');
const { transaction } = require('../models/db');
const { currentElectionId } = require('../utils/electionContext');
const { rollRows } = require('../services/csvService');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt, str, randomCode, isValidEmail, GENDERS } = require('../utils/helpers');

const PER_PAGE = 50;

/** Shape a roll row for the officer's screen. */
function present(v) {
  return {
    id: Number(v.id),
    voterid: v.voterid,
    name: v.name,
    gender: v.gender,
    email: v.email,
    phone: v.phone,
    qr_token: v.qr_token,
    name_local: v.name_local || '',
    isvoted: Number(v.isvoted),
  };
}

const list = asyncHandler(async (req, res) => {
  const q = str(req.query.q);
  const page = Math.max(1, phpInt(req.query.page ?? 1));
  const { total, voters: rows } = await voters.list({ q, limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
  res.json({
    q, page, perPage: PER_PAGE, total,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    voters: rows.map(present),
  });
});

const show = asyncHandler(async (req, res) => {
  const v = await voters.findById(phpInt(req.params.id));
  res.json({ voter: v ? present(v) : null });
});

/** Shared by add and edit — the same validation as the PHP form handler. */
function readForm(body = {}) {
  const v = {
    voterid: str(body.voterid),
    name: str(body.name),
    gender: typeof body.gender === 'string' ? body.gender : 'Other',
    email: str(body.email),
    phone: str(body.phone),
    name_local: str(body.name_local),
  };
  const problems = [];
  if (v.voterid === '' || Buffer.byteLength(v.voterid, 'utf8') > 30) problems.push('Voter ID is required (max 30 characters).');
  if (v.name === '') problems.push('Name is required.');
  if (!GENDERS.includes(v.gender)) v.gender = 'Other';
  if (v.email !== '' && !isValidEmail(v.email)) problems.push('That email address is not valid.');
  if ([...v.name_local].length > 100) problems.push('The Telugu name can be at most 100 characters.');
  return { v, problems };
}

async function save(req, res, id) {
  const { v, problems } = readForm(req.body);
  if (problems.length) {
    return res.status(422).json({ flash: problems.map((p) => flash(p, 'error')) });
  }
  try {
    if (id > 0) {
      await voters.update(id, v);
      return res.json({ flash: [flash('Voter updated.')] });
    }
    v.token = randomCode(10);
    await voters.insert(v);
    return res.status(201).json({ flash: [flash(`Voter added. Access code: ${v.token}`)] });
  } catch (err) {
    if (err.errno === 1062) {
      return res.status(409).json({ flash: [flash(`Voter ID “${v.voterid}” is already on the roll.`, 'error')] });
    }
    if (err.sqlMessage) {
      return res.status(422).json({ flash: [flash(`Could not save the voter: ${err.sqlMessage}`, 'error')] });
    }
    throw err;
  }
}

const create = asyncHandler((req, res) => save(req, res, 0));
const update = asyncHandler((req, res) => save(req, res, phpInt(req.params.id)));

/** A voter who has voted stays on the roll: their ballot cannot be traced
 *  back to them, so removing them would leave more ballots than voters. */
const remove = asyncHandler(async (req, res) => {
  const id = phpInt(req.params.id);
  const v = await voters.findById(id);
  if (!v) return res.status(404).json({ flash: [flash('That voter no longer exists.', 'error')] });
  if (Number(v.isvoted) === 1) {
    return res.status(409).json({ flash: [flash(`${v.name} has already voted and cannot be removed from the roll.`, 'error')] });
  }
  await voters.remove(id);
  return res.json({ flash: [flash('Voter removed from the roll.')] });
});

/** A new access code voids the old card. */
const recode = asyncHandler(async (req, res) => {
  const token = randomCode(10);
  await voters.setToken(phpInt(req.params.id), token);
  res.json({ flash: [flash(`New access code issued: ${token}. Reprint that voter’s card.`)] });
});

/** CSV import: voterid,name,gender,email,phone — header optional, duplicates skipped. */
const importCsv = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(422).json({ flash: [flash('Choose a CSV file to import.', 'error')] });
  }
  const { rows, skipped: badRows } = rollRows(req.file.buffer);
  let added = 0;
  let skipped = badRows;
  for (const row of rows) {
    try {
      await voters.insert({ ...row, token: randomCode(10) });
      added += 1;
    } catch (err) {
      if (!err.sqlMessage) throw err;
      skipped += 1; // duplicate ID, or a value the database refuses
    }
  }
  const msg = `Imported ${added} voter(s).${skipped ? ` Skipped ${skipped} row(s) — blank or duplicate voter ID.` : ''}`;
  return res.json({ flash: [flash(msg)], added, skipped });
});

/**
 * New access codes for the whole roll in one go (returning officer only).
 * Every printed card stops working, so it is refused while voting is open.
 */
const recodeAll = asyncHandler(async (req, res) => {
  if ((await require('../services/electionService').status()) === 'open') {
    return res.status(409).json({ flash: [flash('Voting is open. New codes for everyone would stop every printed card working. Close voting or return to setup first.', 'error')] });
  }
  if (str(req.body && req.body.confirm).toUpperCase() !== 'NEW CODES') {
    return res.status(422).json({ flash: [flash('Type NEW CODES in the box to confirm.', 'error')] });
  }
  const ids = await voters.allIds();
  let done = 0;
  await transaction(async (conn) => {
    for (const { id } of ids) {
      for (let attempt = 0; ; attempt++) {
        try {
          await conn.execute('UPDATE voters SET qr_token = ? WHERE id = ? AND election_id = ?', [randomCode(10), id, currentElectionId()]);
          done += 1;
          break;
        } catch (err) {
          if (err.errno !== 1062 || attempt >= 5) throw err; // retry only a rare collision
        }
      }
    }
  });
  return res.json({ flash: [flash(`New access codes issued to all ${done} voter(s). Print new voter cards — the old cards no longer work.`)], count: done });
});

module.exports = { list, show, create, update, remove, recode, importCsv, recodeAll };
