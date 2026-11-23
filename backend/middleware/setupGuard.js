'use strict';
/**
 * "Not set up yet": until the installer has created the tables, every
 * endpoint except the installer answers 503 NOT_SETUP and the client shows
 * the same page the PHP version did, pointing at the installer.
 */
const setupService = require('../services/setupService');

module.exports = function setupGuard(req, res, next) {
  setupService.tablesPresent().then((ok) => {
    if (ok) return next();
    return res.status(503).json({
      code: 'NOT_SETUP',
      error: 'The election database has not been created.',
    });
  }, next);
};
