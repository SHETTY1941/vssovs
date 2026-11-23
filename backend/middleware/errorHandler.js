'use strict';
/**
 * Centralised error handling. Voters never see a stack trace; the database
 * being down gets its own reply so the client can show "MySQL is not
 * answering", as db.php did.
 */
const config = require('../config');
const { isConnectionError } = require('../config/db');
const { HttpError } = require('../utils/http');

// eslint-disable-next-line no-unused-vars
module.exports = function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(400).json({ error: 'The request could not be read.' });
  }
  if (isConnectionError(err) || err.errno === 1049 /* unknown database */) {
    console.error('[db]', err.code || err.errno, err.message);
    return res.status(503).json({
      code: 'DB_DOWN',
      error: 'MySQL is not answering',
      ...(config.env !== 'production' ? { detail: err.message } : {}),
    });
  }
  console.error(err);
  return res.status(500).json({
    error: 'Something went wrong on the server. Nothing further was changed.',
    ...(config.env !== 'production' ? { detail: err.message } : {}),
  });
};
