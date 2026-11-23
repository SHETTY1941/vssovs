'use strict';
/** Make sure MySQL is reachable and the database exists before anything else runs. */
const db = require('../config/db');

module.exports = function ensureReady(req, res, next) {
  db.ready().then(() => next(), next);
};
