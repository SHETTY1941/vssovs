'use strict';
/** The ballot paper (managecandidate.php): candidates, with photos. */
const candidates = require('../models/candidateModel');
const voters = require('../models/voterModel');
const election = require('../services/electionService');
const { storePhoto, deletePhoto, PhotoError } = require('../services/photoService');
const { asyncHandler, flash } = require('../utils/http');
const { phpInt, str, isValidEmail, GENDERS } = require('../utils/helpers');
const { rollRows } = require('../services/csvService');

const LOCKED = 'The ballot paper is locked because voting has started. Return to setup mode first.';

function present(c) {
  return {
    id: Number(c.id),
    voterid: c.voterid,
    name: c.name,
    email: c.email,
    phone: c.phone,
    gender: c.gender,
    photo: c.photo,
    photoUrl: c.photo ? `/uploads/${encodeURIComponent(c.photo)}` : null,
    votes: Number(c.votes),
  };
}

async function locked() {
  return (await election.status()) !== 'setup'; // the ballot paper is fixed once voting opens
}

const list = asyncHandler(async (req, res) => {
  const rows = await candidates.listByName();
  res.json({ locked: await locked(), candidates: rows.map(present) });
});

const show = asyncHandler(async (req, res) => {
  const c = await candidates.findById(phpInt(req.params.id));
  res.json({ candidate: c ? present(c) : null });
});

async function save(req, res, id) {
  if (await locked()) return res.status(409).json({ flash: [flash(LOCKED, 'error')] });

  const b = req.body || {};
  const c = {
    voterid: str(b.voterid),
    name: str(b.name),
    email: str(b.email),
    phone: str(b.phone),
    gender: GENDERS.includes(b.gender) ? b.gender : 'Other',
    photo: null,
  };

  const problems = [];
  if (c.voterid === '') problems.push('The candidate’s voter ID is required.');
  if (c.name === '') problems.push('The candidate’s name is required.');
  if (c.email !== '' && !isValidEmail(c.email)) problems.push('That email address is not valid.');

  /* The candidate must be on the electoral roll. */
  if (c.voterid !== '' && !(await voters.existsVoterId(c.voterid))) {
    problems.push(`No voter with ID “${c.voterid}” is on the roll. Add them as a voter first.`);
  }

  if (!problems.length) {
    try {
      c.photo = await storePhoto(req.file);
    } catch (err) {
      if (!(err instanceof PhotoError)) throw err;
      problems.push(err.message);
    }
  }

  if (problems.length) {
    return res.status(422).json({ flash: problems.map((p) => flash(p, 'error')) });
  }

  try {
    if (id > 0) {
      const before = c.photo !== null ? await candidates.findById(id) : null;
      await candidates.update(id, c);
      /* Remove the file the old row pointed at — only once the new one is saved. */
      if (before && before.photo) await deletePhoto(before.photo);
      return res.json({ flash: [flash('Candidate updated.')] });
    }
    await candidates.insert(c);
    return res.status(201).json({ flash: [flash('Candidate added to the ballot paper.')] });
  } catch (err) {
    await deletePhoto(c.photo); // do not leave an orphan file
    if (err.errno === 1062) {
      return res.status(409).json({ flash: [flash(`Voter ID “${c.voterid}” is already standing.`, 'error')] });
    }
    if (err.sqlMessage) {
      return res.status(422).json({ flash: [flash(`Could not save the candidate: ${err.sqlMessage}`, 'error')] });
    }
    throw err;
  }
}

const create = asyncHandler((req, res) => save(req, res, 0));
const update = asyncHandler((req, res) => save(req, res, phpInt(req.params.id)));

/** A candidate with votes stays on the paper. */
const remove = asyncHandler(async (req, res) => {
  if (await locked()) return res.status(409).json({ flash: [flash(LOCKED, 'error')] });
  const id = phpInt(req.params.id);
  const c = await candidates.findById(id);
  if (!c) return res.status(404).json({ flash: [flash('That candidate no longer exists.', 'error')] });
  if (Number(c.votes) > 0) {
    return res.status(409).json({ flash: [flash(`${c.name} already has votes and cannot be removed.`, 'error')] });
  }
  await candidates.remove(id);
  await deletePhoto(c.photo);
  return res.json({ flash: [flash(`${c.name} removed from the ballot paper.`)] });
});

/**
 * CSV import: voterid,name,gender,email,phone — the same columns as the
 * electoral roll, and the same rules as adding one candidate by hand.
 * Photos are added afterwards with Edit.
 */
const importCsv = asyncHandler(async (req, res) => {
  if (await locked()) return res.status(409).json({ flash: [flash(LOCKED, 'error')] });
  if (!req.file) return res.status(422).json({ flash: [flash('Choose a CSV file to import.', 'error')] });

  const { rows, skipped: blank } = rollRows(req.file.buffer);
  let added = 0; let notOnRoll = 0; let standing = 0; let invalid = blank;
  for (const row of rows) {
    if (row.email !== '' && !isValidEmail(row.email)) { invalid += 1; continue; }
    if (!(await voters.existsVoterId(row.voterid))) { notOnRoll += 1; continue; }
    try {
      await candidates.insert({ ...row, photo: null });
      added += 1;
    } catch (err) {
      if (err.errno === 1062) standing += 1;
      else if (err.sqlMessage) invalid += 1;
      else throw err;
    }
  }
  const skippedParts = [];
  if (notOnRoll) skippedParts.push(`${notOnRoll} not on the electoral roll`);
  if (standing) skippedParts.push(`${standing} already standing`);
  if (invalid) skippedParts.push(`${invalid} blank or invalid`);
  const msg = `Imported ${added} candidate(s).${skippedParts.length ? ` Skipped: ${skippedParts.join(', ')}.` : ''}`;
  return res.json({ flash: [flash(msg, added ? 'ok' : 'warn')], added, notOnRoll, standing, invalid });
});

module.exports = { list, show, create, update, remove, importCsv };
