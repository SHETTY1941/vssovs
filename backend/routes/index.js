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
const { requireAdmin, requireRole, requireVoter } = require('../middleware/auth');
const officers = require('../controllers/officersController');
const resolveElection = require('../middleware/election');
const setupService = require('../services/setupService');
const electionsCtl = require('../controllers/electionsController');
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
router.get('/meta', (req, res, next) => { // header.php + footer.php
  setupService.tablesPresent().then((ok) => (ok ? resolveElection(req, res, () => pub.meta(req, res, next)) : pub.metaBeforeSetup(req, res)), next);
});

/* --------------------------------------------- everything else needs tables */
router.use(setupGuard);
router.use(resolveElection); // every request below knows which election it is about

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

/* officers and desk assistants (re-checked against the database on every request) */
const admin = express.Router();
admin.use(requireAdmin);
const officer = requireRole('super_admin', 'officer'); // election officers
const superAdmin = requireRole('super_admin'); // staff accounts and global settings

admin.get('/account', officers.account); // my account
admin.post('/account/password', officers.changePassword);
admin.get('/officers', superAdmin, officers.list); // accounts and roles
admin.post('/officers', superAdmin, officers.create);
admin.post('/officers/:id/reset-password', superAdmin, officers.resetPassword);
admin.post('/officers/:id/role', superAdmin, officers.setRole);
admin.post('/officers/:id/active', superAdmin, officers.setActive);

admin.get('/elections', electionsCtl.list); // elections, and the working election
admin.post('/elections/:id/select', electionsCtl.select);

admin.get('/dashboard', dash.overview); // admindashboard.php
admin.post('/election/status', officer, dash.setStatus);
admin.post('/election/seats', officer, dash.setSeats);
admin.post('/election/publish', officer, dash.setPublish);
admin.post('/election/reset', officer, dash.reset);

admin.get('/voters', roll.list); // managevoter.php
admin.post('/voters', roll.create);
admin.post('/voters/import', csvUpload, roll.importCsv);
admin.post('/voters/recode-all', officer, roll.recodeAll);
admin.get('/voters/:id', roll.show);
admin.put('/voters/:id', roll.update);
admin.delete('/voters/:id', officer, roll.remove);
admin.post('/voters/:id/recode', roll.recode);

admin.get('/candidates', officer, cand.list); // managecandidate.php
admin.post('/candidates', officer, photoUpload, cand.create);
admin.post('/candidates/import', officer, csvUpload, cand.importCsv);
admin.get('/candidates/:id', officer, cand.show);
admin.put('/candidates/:id', officer, photoUpload, cand.update);
admin.delete('/candidates/:id', officer, cand.remove);

admin.get('/cards', cards.cards); // generateQR.php

admin.get('/desk', desk.adminState); // voting desks
admin.post('/desk/regenerate', officer, desk.regenerate);
admin.post('/desk/required', officer, desk.setRequired);

router.use('/admin', admin);

/* results.php — public once published */
router.get('/results', results.results);

/* voting desks */
router.get('/desk', desk.state);
router.post('/desk/unlock', desk.unlock);
router.post('/desk/end', desk.end); // the officer's button on the desk

/* the voter's path */
router.get('/vote/signin', vote.signinState); // voterlogin.php
router.post('/vote/signin', vote.signin);
router.get('/vote/ballot', requireVoter, vote.ballot); // voterpanel.php
router.post('/vote/cast', requireVoter, vote.cast); // castvote.php
router.get('/vote/receipt', vote.receipt); // votesuccess.php
router.post('/vote/leave', vote.leave); // leaveballot.php

module.exports = router;
