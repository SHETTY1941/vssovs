'use strict';
/**
 * Candidate photo uploads (store_photo / delete_photo in functions.php).
 *
 * The file's real contents decide whether it is accepted — never its name or
 * the browser's stated type — and the server picks the stored filename, so a
 * file called "shell.php" can never land on disk under that name.
 */
const fs = require('fs/promises');
const path = require('path');
const { imageSize } = require('image-size');
const config = require('../config');
const { randomCode } = require('../utils/helpers');
const db = require('../config/db');

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

class PhotoError extends Error {}

const ALLOWED = { jpg: 'jpg', png: 'png', webp: 'webp' };

/** Returns the stored filename, or null when no file was sent. */
async function storePhoto(file) {
  if (!file) return null;
  if (file.size > config.app.maxPhotoBytes) {
    throw new PhotoError('That photo is larger than 2 MB. Use a smaller image.');
  }

  let type;
  try {
    type = imageSize(file.buffer).type; // parses the image like getimagesize()
  } catch {
    type = undefined;
  }
  const ext = ALLOWED[type];
  if (!ext) {
    throw new PhotoError('Only JPG, PNG or WebP images are accepted.');
  }

  const filename = `cand_${randomCode(12)}.${ext}`;
  if (config.app.photoStorage === 'database') {
    await db.getPool().execute('INSERT INTO photos (filename, mime, data) VALUES (?, ?, ?)',
      [filename, MIME[ext], file.buffer]);
    return filename;
  }
  try {
    await fs.mkdir(config.app.uploadDir, { recursive: true });
  } catch {
    throw new PhotoError('The uploads folder is missing and could not be created.');
  }
  try {
    await fs.writeFile(path.join(config.app.uploadDir, filename), file.buffer, { flag: 'wx' });
  } catch {
    throw new PhotoError('Could not save the photo. Check folder permissions.');
  }
  return filename;
}

/** Delete a stored photo, ignoring anything that looks like a path. */
async function deletePhoto(filename) {
  if (!filename || path.basename(filename) !== filename) return;
  if (config.app.photoStorage === 'database') {
    try { await db.getPool().execute('DELETE FROM photos WHERE filename = ?', [filename]); } catch { /* gone */ }
    return;
  }
  try {
    await fs.unlink(path.join(config.app.uploadDir, filename));
  } catch {
    /* already gone */
  }
}

/** Read a stored photo from the database: { mime, data } or null. */
async function readPhoto(filename) {
  const [r] = await db.getPool().execute('SELECT mime, data FROM photos WHERE filename = ?', [filename]);
  return r[0] || null;
}

module.exports = { storePhoto, deletePhoto, readPhoto, PhotoError };
