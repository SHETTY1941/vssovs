'use strict';
/** Builds the Express application. server.js starts it; the tests import it. */
const express = require('express');
const helmet = require('helmet');
const path = require('path');
const config = require('./config');
const ensureReady = require('./middleware/ready');
const sessionMiddleware = require('./middleware/session');
const errorHandler = require('./middleware/errorHandler');
const routes = require('./routes');
const { readPhoto } = require('./services/photoService');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use(helmet({
  // The React app is served by the frontend container, which sets its own CSP.
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' },
}));

/* Liveness probe for Docker: does not touch MySQL. */
app.get('/healthz', (req, res) => res.json({ ok: true }));

/* Readiness probe: MySQL reachable and the database present. */
app.get('/readyz', ensureReady, (req, res) => res.json({ ok: true }));

/*
 * Candidate photos. Only files the server itself named (cand_XXXXXXXXXXXX.ext)
 * are served, always as images, never executed — the job the uploads/.htaccess
 * file used to do.
 */
app.get('/uploads/:file', ensureReady, async (req, res, next) => {
  const { file } = req.params;
  if (!/^cand_[A-Z0-9]{12}\.(jpg|png|webp)$/.test(file)) return res.status(404).end();
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  if (config.app.photoStorage === 'database') {
    try {
      const photo = await readPhoto(file);
      if (!photo) return res.status(404).end();
      res.set('Cache-Control', 'public, max-age=3600');
      return res.type(photo.mime).send(photo.data);
    } catch (err) {
      return next(err);
    }
  }
  return res.sendFile(path.join(config.app.uploadDir, file), { dotfiles: 'deny', maxAge: '1h' }, (err) => {
    if (!err) return;
    if (err.code === 'ENOENT' || err.status === 404) {
      if (!res.headersSent) res.status(404).end();
      return;
    }
    next(err);
  });
});

app.use('/api', ensureReady, sessionMiddleware, express.json({ limit: '100kb' }), routes);

app.use('/api', (req, res) => res.status(404).json({ error: 'No such API endpoint.' }));

app.use(errorHandler);

module.exports = app;
