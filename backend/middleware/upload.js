'use strict';
/**
 * Multipart uploads, held in memory so nothing reaches disk until it has
 * been checked (photos) or parsed (CSV).
 */
const multer = require('multer');
const config = require('../config');

const photo = multer({
  storage: multer.memoryStorage(),
  // Slightly above 2 MB so the friendly "larger than 2 MB" message can be shown.
  limits: { fileSize: config.app.maxPhotoBytes + 1, files: 1, fields: 20 },
}).single('photo');

const csv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.app.maxCsvBytes, files: 1, fields: 10 },
}).single('csv');

function wrap(mw, tooLarge, unfinished) {
  return (req, res, next) =>
    mw(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(422).json({ flash: [{ message: tooLarge, type: 'error' }] });
      }
      return res.status(400).json({ flash: [{ message: unfinished, type: 'error' }] });
    });
}

module.exports = {
  // Same wording as store_photo() in functions.php.
  photoUpload: wrap(photo, 'That photo is larger than 2 MB. Use a smaller image.', 'The photo did not finish uploading. Try again.'),
  csvUpload: wrap(csv, 'That file is too large to import.', 'The file did not finish uploading. Try again.'),
};
