'use strict';
/**
 * The PHP pages answered a form with "flash a message, redirect somewhere".
 * The API keeps that contract in JSON so the React client can do the same:
 *
 *   { flash: [{ message, type }], redirect: '/path' , ...data }
 *
 * type is one of ok | error | info | warn (the same notice styles as before).
 */

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function flash(message, type = 'ok') {
  return { message, type };
}

/** Send a JSON reply carrying one or more flash messages and an optional redirect. */
function reply(res, status, { flashes = [], redirect, ...data } = {}) {
  const body = { ...data };
  if (flashes.length) body.flash = flashes;
  if (redirect) body.redirect = redirect;
  return res.status(status).json(body);
}

/** Wrap an async route handler so rejected promises reach the error handler. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { HttpError, flash, reply, asyncHandler };
