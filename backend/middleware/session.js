'use strict';
/**
 * Server-side sessions, configured like the PHP ones:
 * HttpOnly cookie named VSSTOVS, SameSite=Lax, Secure when served over HTTPS,
 * browser-session lifetime, idle expiry on the server.
 */
const session = require('express-session');
const config = require('../config');
const MySQLSessionStore = require('../services/sessionStore');

const store = new MySQLSessionStore({ idleSeconds: config.session.idleMinutes * 60 });

const secure = config.session.secure === 'auto' ? 'auto' : config.session.secure === 'true';

module.exports = session({
  name: config.session.cookieName,
  secret: config.session.secret,
  store,
  resave: false,
  saveUninitialized: false,
  unset: 'destroy',
  cookie: {
    httpOnly: true, // JavaScript cannot read the cookie
    sameSite: 'lax', // blocks most cross-site form posts
    secure,
    path: '/',
  },
});
