'use strict';
/**
 * REST API. Each group maps to one or more of the original PHP pages; the
 * mapping is listed in README.md ("API").
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const setupGuard = require('../middleware/setupGuard');
const { csrfCheck } = require('../middleware/csrf');
const { requireAdmin, requireVoter } = require('../middleware/auth');
const { photoUpload, csvUpload } = require('../middleware/upload');

const pub = require('../controllers/publicController');
const auth = require('../controllers/adminAuthController');
const dash = require('../controllers/dashboardController');
const roll = require('../controllers/voterController');
const cand = require('../controllers/candidateController');
const cards = require('../controllers/cardsController');
const results = require('../controllers/resultsController');
const vote = require('../controllers/ballotController');
const desk = require('../controllers/deskController');

const router = express.Router();

// Every state-changing request must carry the session's CSRF token.
router.use(csrfCheck);

/* ----------------------------------------------- works before installation */
router.get('/csrf', pub.csrf);
router.get('/setup', pub.setupState); // setup.php
router.post('/setup', pub.runSetup);
router.get('/meta', pub.meta); // header.php + footer.php (status defaults to "setup" before install)

/* --------------------------------------------- everything else needs tables */
router.use(setupGuard);

router.get('/home', pub.home); // index.php

/* officer sign-in (adminlogin.php, adminlogout.php) */
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.adminLoginIpLimit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts from this network. Try again in 15 minutes.' },
});
router.get('/admin/session', auth.state);
router.post('/admin/login', adminLoginLimiter, auth.login);
router.post('/admin/logout', auth.logout);

/* officer-only */
const admin = express.Router();
admin.use(requireAdmin);

admin.get('/dashboard', dash.overview); // admindashboard.php
admin.post('/election/status', dash.setStatus);
admin.post('/election/seats', dash.setSeats);
admin.post('/election/publish', dash.setPublish);
admin.post('/election/reset', dash.reset);

admin.get('/voters', roll.list); // managevoter.php
admin.post('/voters', roll.create);
admin.post('/voters/import', csvUpload, roll.importCsv);
admin.get('/voters/:id', roll.show);
admin.put('/voters/:id', roll.update);
admin.delete('/voters/:id', roll.remove);
admin.post('/voters/:id/recode', roll.recode);

admin.get('/candidates', cand.list); // managecandidate.php
admin.post('/candidates', photoUpload, cand.create);
admin.post('/candidates/import', csvUpload, cand.importCsv);
admin.get('/candidates/:id', cand.show);
admin.put('/candidates/:id', photoUpload, cand.update);
admin.delete('/candidates/:id', cand.remove);

admin.get('/cards', cards.cards); // generateQR.php

admin.get('/desk', desk.adminState); // voting desks (new)
admin.post('/desk/regenerate', desk.regenerate);
admin.post('/desk/required', desk.setRequired);

router.use('/admin', admin);

/* results.php — public once published */
router.get('/results', results.results);

/* voting desks */
router.get('/desk', desk.state);
router.post('/desk/unlock', desk.unlock);

/* the voter's path */
router.get('/vote/signin', vote.signinState); // voterlogin.php
router.post('/vote/signin', vote.signin);
router.get('/vote/ballot', requireVoter, vote.ballot); // voterpanel.php
router.post('/vote/cast', requireVoter, vote.cast); // castvote.php
router.get('/vote/receipt', vote.receipt); // votesuccess.php
router.post('/vote/leave', vote.leave); // leaveballot.php

module.exports = router;
