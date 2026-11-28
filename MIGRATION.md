# Migration record: PHP → React + Express + MySQL

The PHP source in `legacy-php/` was treated as the single source of truth.
Before migrating, its own test suite was run against MariaDB and PHP 8.3 as a
baseline (43/43 end-to-end checks passing).

Legend for the checklist columns: **A** analysed · **FE** React implemented ·
**BE** Express implemented · **DB** MySQL integration · **T** tested ·
**V** verified against the original behaviour. “API” = `backend/tests`,
“UI” = `e2e/ui-walkthrough.mjs`.

## Feature inventory and checklist

| # | Feature | PHP source | Tables | React | Express | A | FE | BE | DB | T | V |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | First-run installer: create tables, upgrade old DB (add `qr_token`, issue codes), default settings, first officer, self-lock | setup.php | all | pages/Setup.jsx | publicController.runSetup, services/setupService | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 2 | “Not set up yet” / “MySQL is not answering” stop pages | includes/db.php | — | components/FatalScreen.jsx | middleware/setupGuard, errorHandler | ✅ | ✅ | ✅ | ✅ | UI | ✅ |
| 3 | Officer sign-in, constant-time check, 5 tries / 15 min per session, rehash on cost change | adminlogin.php | admin | pages/AdminLogin.jsx | adminAuthController.login | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 4 | Officer sign-out (session and cookie destroyed) | adminlogout.php | — | layouts/Layout.jsx | adminAuthController.logout | ✅ | ✅ | ✅ | — | API, UI | ✅ |
| 5 | Access control: officer pages redirect strangers to sign-in | functions.php `require_admin` | — | useApi redirect | middleware/auth.requireAdmin | ✅ | ✅ | ✅ | — | API | ✅ |
| 6 | CSRF token on every form, 419 “This form expired…” | functions.php `csrf_*` | — | services/api.js | middleware/csrf | ✅ | ✅ | ✅ | — | API | ✅ |
| 7 | Public home: stage, turnout (only once voting started), link to published results | index.php | voters, settings | pages/Home.jsx | publicController.home | ✅ | ✅ | ✅ | ✅ | UI | ✅ |
| 8 | Header status pill, admin sub-nav, footer date | header.php, footer.php | settings | layouts/Layout.jsx | publicController.meta | ✅ | ✅ | ✅ | ✅ | UI | ✅ |
| 9 | Dashboard stats: roll, voted, turnout, candidates, marks in the box | admindashboard.php | voters, candidates, ballots | pages/Dashboard.jsx | dashboardController.overview | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 10 | Open / close / return to setup; cannot open with no candidates or empty roll; confirm dialogs | admindashboard.php | settings | Dashboard.jsx | dashboardController.setStatus | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 11 | Choices per voter, clamped 1–20 | admindashboard.php | settings | Dashboard.jsx | dashboardController.setSeats | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 12 | Publish / hide results | admindashboard.php | settings | Dashboard.jsx | dashboardController.setPublish | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 13 | Clear the count (type RESET, one transaction, back to setup) | admindashboard.php | ballots, candidates, voters, settings | Dashboard.jsx | dashboardController.reset | ✅ | ✅ | ✅ | ✅ | API | ✅ |
| 14 | Add / edit voter with validation; duplicate ID refused | managevoter.php | voters | pages/Voters.jsx | voterController.create/update | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 15 | Remove voter (refused once they have voted) | managevoter.php | voters | Voters.jsx | voterController.remove | ✅ | ✅ | ✅ | ✅ | API | ✅ |
| 16 | Reissue access code (voids the old card) | managevoter.php | voters | Voters.jsx | voterController.recode | ✅ | ✅ | ✅ | ✅ | UI | ✅ |
| 17 | CSV import (BOM, CRLF, quotes, header detection, blanks, duplicates, gender default) | managevoter.php | voters | Voters.jsx | voterController.importCsv, services/csvService | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 18 | Search (ID/name/email/phone), 50 per page, ordered by name | managevoter.php | voters | Voters.jsx | voterController.list | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 19 | Electoral roll PDF (marked register) | managevoter.php (JS) | — | services/pdf.js | — | ✅ | ✅ | — | — | UI | ✅ |
| 20 | Add / edit candidate: must be on the roll, duplicate refused, photo optional | managecandidate.php | candidates, voters | pages/Candidates.jsx | candidateController.create/update | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 21 | Photo upload: ≤ 2 MB, JPG/PNG/WebP by content, server-chosen name, old file removed | functions.php `store_photo` | candidates | Candidates.jsx | services/photoService | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 22 | Ballot paper locked once voting opens | managecandidate.php | settings | Candidates.jsx | candidateController (locked) | ✅ | ✅ | ✅ | ✅ | API | ✅ |
| 23 | Remove candidate (refused once they have votes; photo deleted) | managecandidate.php | candidates | Candidates.jsx | candidateController.remove | ✅ | ✅ | ✅ | ✅ | API | ✅ |
| 24 | Candidate list PDF with passport-ratio photos | managecandidate.php (JS) | — | services/pdf.js | — | ✅ | ✅ | — | — | UI | ✅ |
| 25 | Voter cards PDF: all / not yet voted, two per row, name fitting, single reprint | generateQR.php | voters | pages/VoterCards.jsx, services/pdf.js | cardsController | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 26 | Warning for names the card font cannot print | generateQR.php | voters | VoterCards.jsx | cardsController | ✅ | ✅ | ✅ | ✅ | — (code reviewed) | ✅ |
| 27 | Voter sign-in by access code (normalised), 10 tries / 10 min, refused if already voted or not open | voterlogin.php | voters, settings | pages/VoterLogin.jsx | ballotController.signin | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 28 | QR scanning (secure-context check, fallback messages) | voterlogin.php (JS) | — | components/QrScanner.jsx | — | ✅ | ✅ | — | — | — (needs a camera) | ✅ code |
| 29 | Ballot paper: re-reads the roll, radio for 1 seat, checkboxes + counter + limit for more, confirm, no double submit | voterpanel.php | voters, candidates | pages/Ballot.jsx | ballotController.ballot | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 30 | Record the vote: one transaction, row lock, dedupe, limit, phantom check, secret ballot | castvote.php | voters, candidates, ballots | Ballot.jsx | services/votingService | ✅ | ✅ | ✅ | ✅ | API (6 and 25 concurrent devices), UI | ✅ |
| 31 | Receipt shown once, back to the home screen after 20 s | votesuccess.php | — | pages/VoteSuccess.jsx | ballotController.receipt | ✅ | ✅ | ✅ | — | API, UI | ✅ |
| 32 | Abandon a ballot without voting | leaveballot.php | — | Ballot.jsx | ballotController.leave | ✅ | ✅ | ✅ | — | UI | ✅ |
| 33 | Results: private until published, tie-sharing ranks, shares, bars, tie notice, phones officer-only, top-N, 30 s refresh while open, print | results.php | candidates, voters, ballots | pages/Results.jsx | resultsController | ✅ | ✅ | ✅ | ✅ | API, UI | ✅ |
| 34 | Declaration of the count PDF (officer only) | results.php (JS) | — | services/pdf.js | — | ✅ | ✅ | — | — | UI | ✅ |
| 35 | Uploads folder never executes or serves scripts | uploads/.htaccess | — | — | app.js `/uploads/:file` | ✅ | — | ✅ | — | API | ✅ |
| 36 | Config and includes not reachable from the web | .htaccess | — | — | not applicable: no PHP files are served | ✅ | — | ✅ | — | — | ✅ |
| 37 | Offline operation (bundled fonts and libraries) | assets/ | — | Vite bundle | — | ✅ | ✅ | — | — | CSP blocks all external loads; UI passes | ✅ |
| 38 | Run without Docker (XAMPP's MySQL) | README (XAMPP) | all | `npm start` → scripts/dev.mjs | same API | ✅ | ✅ | ✅ | ✅ | UI (37/37 on the Vite dev server) | ✅ |
| 39 | Hosted MySQL (TLS with certificate check, one-database accounts) | — (new) | all | — | config/db.js `DB_SSL`, `DB_SSL_CA` | ✅ | — | ✅ | ✅ | API 113/113 and UI 37/37 over TLS-only MySQL | ✅ |
| 40 | Docker / Codespaces | docker-compose.yml, .docker/, .devcontainer | — | frontend/Dockerfile | backend/Dockerfile | ✅ | ✅ | ✅ | ✅ | ⚠️ see README “Verification status” | — |

Multilingual support: **not present in the original**, so there was nothing to
migrate.

## Database

The five election tables (`admin`, `voters`, `candidates`, `ballots`,
`settings`) are **unchanged**: same columns, types, keys, unique constraints,
index and foreign key. One table was added, `sessions`, because PHP's session
files have no equivalent in a containerised Node app
(`database/migrations/001_add_sessions_table.sql`). Existing data imports
without conversion; this was tested with a database created by the PHP version
(`database/migrations/import-legacy.sh`).

## Deliberate differences

These are the only places where behaviour differs, each for a stated reason.

**Bugs in the original that were fixed rather than copied**

1. *Editing a candidate's photo deleted the old file before saving the row.*
   If the save then failed (e.g. a duplicate voter ID), the candidate was left
   pointing at a deleted photo. The old file is now removed only after a
   successful save. (Test: “a failed edit keeps the existing photo”.)
2. *`setup.php` had a stray `catch (RuntimeException)` inside the access-code
   loop* that pushed into the wrong error list. The loop now retries only on a
   duplicate-key collision, as the comment intended.
3. *The README said `http://localhost:8080` but `docker-compose.yml` published
   port 8090.* Both now say 8080 (configurable with `APP_PORT`).
4. *The candidate-list PDF passed WebP photos to jsPDF as JPEG*, which fails.
   WebP is now passed as WebP.

**Small UX choices forced or suggested by the new architecture**

5. When an add/edit form is **refused** (validation error, duplicate ID), the
   form keeps what was typed. The PHP version redirected and emptied the form.
   Successful saves still redirect exactly as before (keeping `?q=` for voter
   edits, dropping it after delete/recode/import).
6. “Not you? Sign out of this ballot” is a button that POSTs (with CSRF) instead
   of a GET link, because it changes the session.
7. The results page re-reads the count every 30 s instead of reloading the whole
   page; the effect on screen is the same.
8. The backend creates the database itself if it is missing (Docker creates it
   anyway). A missing *tables* condition still shows “Not set up yet”.
9. The installer's “delete setup.php” reminder is gone — there is no file to
   delete; the installer endpoint locks itself permanently once an officer exists.
10. Photo URLs are `/uploads/<file>` and pages have clean routes (`/admin`,
    `/vote`, …); old `.php` addresses redirect.

**Security additions (no change to legitimate use)**

11. A per-network limit on officer sign-in (30 per 15 min) on top of the
    original per-session limit.
12. Content-Security-Policy and related headers from nginx; `helmet` on the API;
    MySQL not published outside Docker; the backend runs as a non-root user.
13. jsPDF upgraded from 2.5.2 (bundled in the PHP version) to 4.2.1, because
    the 2.x line has published security advisories.

## Changes requested after the migration (v2.1)

These go beyond the original PHP behaviour, at the owner's request.

1. **New visual design.** Bricolage Grotesque headings, Atkinson Hyperlegible
   body text (built for readability), indelible-ink violet; ballot shown as a
   grid of photo cards; election stages shown as a track on the dashboard.
   Fonts are bundled, so it still works offline.
2. **No counts on voter-facing screens.** The confirmation after voting no
   longer shows the voter's name or how many marks were recorded, and the
   public home page and the voter sign-in page no longer show turnout. The
   API no longer sends those numbers to them. Officers still see everything
   on the dashboard and the results page.
3. **A chime when a vote is recorded**, with an ink-stamp animation. The sound
   is synthesised in the browser (no audio file) and is identical for every
   ballot, so it reveals nothing about the choice.

## Changes requested after the migration (v2.2)

4. **Voting desks.** Votes are accepted only on devices unlocked with the
   officer's desk code (text or QR); the desk runs full screen and shows only
   the voting screens; leaving full screen pauses it until the code is shown;
   showing the code at sign-in ends the desk; a new code locks every desk.
   Enforced on the server (`/api/vote/*` answers 403 `NOT_DESK` elsewhere). The
   cast confirmation is now drawn on the page, because the browser's confirm()
   dialog leaves full screen. A dashboard switch allows any device, for testing.
5. **Candidate CSV import** with the roll's columns and the single-candidate
   rules (on the roll, not already standing, valid email); skips are counted
   by reason.
6. **Vercel + Render deployment**: `frontend/vercel.json` (proxy, security
   headers, old-URL redirects) and `render.yaml`. `PHOTO_STORAGE=database`
   keeps candidate photos in MySQL for hosts without a lasting disk (new
   `photos` table, created automatically).

Tests: API 134/134 (new: `07-desk`, `08-candidate-import`, `09-photo-database`);
browser walkthrough 48/48, including full screen held across a vote and the
pause on leaving it.

## Changes requested after the migration (v2.3)

7. **Officer accounts and roles** (returning officer, desk assistant) with
   server-side checks on every route; one-time passwords; password rules;
   per-account lockout; sign-out everywhere on password change; 12-hour
   officer sessions. New `admin` columns are added automatically to an
   existing database (tested against a PHP-era database).
8. **New access codes for everyone** in one click (refused while voting is open).
9. **Telugu**: optional Telugu name per voter (form and CSV), English / Telugu /
   both on voter cards (browser-shaped text), English/తెలుగు switch on the
   voter screens.
10. **Passport-size candidate photos** (35 × 45 mm in the candidate PDF; the
    same 7:9 shape, larger, on the ballot, results and lists).

Tests: API 148/148 (new: `10-officers`); browser walkthrough 56/56.
