# VSSTOVS Committee Election

A voting system for a committee election: the returning officer builds the
roll, prints a QR card for each voter, opens the ballot, and voters cast their
vote by scanning their card. Ballots are secret, a card can vote only once,
and the count is auditable.

This branch is a **technology migration** of the original PHP application
(kept unchanged in [`legacy-php/`](legacy-php/)) to **React + Node.js/Express +
MySQL**, run with **Docker Compose**. The election rules, workflow, database
tables, wording and visual design are the same; [`MIGRATION.md`](MIGRATION.md)
lists every original feature and where it now lives.

**It still needs no internet.** Fonts, the PDF library, the QR generator and the
QR scanner are bundled into the build, so it works on a hall network with no
connection.

---

## Quick start

Two ways, each one command:

- **Without Docker** (Node.js + your own MySQL, e.g. XAMPP): `npm start` — see
  [Run locally without Docker](#run-locally-without-docker--one-command).
- **With Docker**: `docker compose up --build`, below.

## Quick start (Docker)

You need Docker Desktop (Windows/macOS) or Docker Engine with the Compose
plugin (Linux).

```bash
cp .env.example .env          # then edit .env: set the three CHANGE_ME values
docker compose up --build
```

Open **<http://localhost:8080>**. A fresh system says *“Not set up yet”*: follow
**Run the installer**, choose the officer's username and password, and you are
ready. The installer locks itself once an officer exists.

To generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# or:  openssl rand -hex 32
```

Stop with `Ctrl+C` or `docker compose down`. **Your data survives**: the
database and the candidate photos live in the named volumes `mysql-data` and
`uploads`. Only `docker compose down -v` deletes them — don't run that during
an election.

**GitHub Codespaces** works too: create a codespace on this branch; it writes a
`.env` with random secrets and starts the stack, then forwards port 8080.

---

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite 8 — served by nginx 1.28 |
| Backend | Node.js 22, Express 4, express-session, mysql2, bcryptjs, multer, helmet |
| Database | MySQL 8.4 (also tested on MySQL 8.0 and MariaDB 10.11) |
| PDFs and QR | jsPDF + jspdf-autotable, qrcode, html5-qrcode (all bundled) |
| Containers | Docker, Docker Compose |

## Architecture

```
 browser ──► frontend (nginx :80, published on :8080)
               ├─ /            React app (static build)
               ├─ /api/*   ──► backend (Express :4000) ──► db (MySQL :3306)
               └─ /uploads/* ─► backend                      volume: mysql-data
                                volume: uploads (candidate photos)
```

The browser only ever talks to one origin. nginx serves the React build and
forwards `/api` and `/uploads` to Express, so the session cookie and CSRF token
behave exactly as they did for the PHP forms. MySQL is not published to the
host at all.

The PHP pages answered every form with *“flash a message, redirect”*. The API
keeps that contract in JSON — `{ "flash": [{ "message", "type" }], "redirect": "/path" }` —
and the React client applies it, so the same messages appear on the same pages.

## Folder structure

```
backend/
  config/        environment config, MySQL pool (lazy database creation)
  controllers/   one per original page group: setup, auth, dashboard, voters,
                 candidates, cards, results, ballot
  routes/        REST routes (index.js maps each to its PHP page)
  middleware/    session, CSRF, auth, setup guard, uploads, error handler
  services/      voting transaction, photo checks, CSV import, installer,
                 election state, MySQL session store
  models/        parameterised SQL for each table, schema definition
  utils/         PHP-compatible helpers ((int) casts, round(), dates)
  tests/         API integration tests (node:test) — 113 checks
  uploads/       candidate photos (a Docker volume in production)
frontend/
  src/pages/     one React page per original PHP page
  src/layouts/   masthead, admin sub-navigation, footer (header.php/footer.php)
  src/services/  API client, PDF generation
  src/assets/    the original styles.css and fonts, unchanged
  nginx/         nginx config template (proxy, security headers, old-URL redirects)
database/
  schema.sql                 full schema (election tables unchanged + sessions)
  migrations/                the one schema change, and the legacy import script
e2e/             browser walkthrough of a whole election (Playwright)
legacy-php/      the original application, untouched
```

---

## Configuration

All settings come from `.env` (see [`.env.example`](.env.example)). Nothing
secret is in the code.

| Variable | Default | Meaning |
|---|---|---|
| `APP_PORT` | `8080` | Port the system is published on |
| `MYSQL_ROOT_PASSWORD` | — | MySQL root password (required) |
| `DB_NAME` / `DB_USER` / `DB_PASS` | `online_election` / `election` / — | The application's database and account |
| `SESSION_SECRET` | — | Signs the session cookie (required, long and random) |
| `APP_NAME` | `VSSTOVS Committee Election` | Shown in the masthead, on cards and PDFs |
| `APP_TIMEZONE` | `Asia/Kolkata` | Used for ballot timestamps and the footer date |
| `LOGIN_ATTEMPT_LIMIT` | `5` | Wrong officer passwords allowed per 15 minutes |
| `SESSION_IDLE_MINUTES` | `24` | Idle time before a session expires (PHP's default) |
| `COOKIE_SECURE` | `auto` | `true` if you serve the site over HTTPS |

## Database initialisation

You don't need to run any SQL. When the backend first reaches MySQL it makes
sure the database exists and creates its `sessions` table. The installer at
`/setup` then creates the five election tables, fills in the default settings
and registers the officer — the same job `setup.php` did, including upgrading
an older database that lacks access codes.

To build the tables by hand instead: `mysql -u USER -p online_election < database/schema.sql`.

### Moving an existing election from the PHP version

The election tables are identical, so the data moves across as-is: officer
passwords keep working and already-printed voter cards stay valid.

```bash
# on the old machine (XAMPP: run from C:\xampp\mysql\bin)
mysqldump -u root --single-transaction --default-character-set=utf8mb4 \
  online_election admin voters candidates ballots settings > legacy.sql

# here, with the stack running
docker compose up -d
./database/migrations/import-legacy.sh legacy.sql path/to/old/uploads
```

The script refuses to overwrite a database that already has an officer or
voters (override with `FORCE=1`), copies the candidate photos into the
`uploads` volume, and checks that the ballot box and the candidate totals
agree. This procedure was tested with a database created by the PHP version.

---

## Running an election

Unchanged from the PHP version. Everything is driven from **Dashboard**, which
shows the current stage at the top.

| Stage | What voters see | What the officer does |
|---|---|---|
| **Not started** | “Voting has not opened yet” | Build the roll, add candidates, print cards |
| **Voting open** | The sign-in page and the ballot | Watch turnout |
| **Voting closed** | “The ballot is closed” | Read the count, then publish it |

1. **Voters** — add them one at a time, or import a CSV in the format
   `voterid,name,gender,email,phone` (`e2e/fixtures/voters-sample.csv` is a
   working example). Duplicate voter IDs are refused.
2. **Candidates** — a candidate must already be on the roll. Add them one at
   a time, or import a CSV with the same columns as the voter list
   (`e2e/fixtures/candidates-sample.csv`); rows not on the roll, already
   standing or with an invalid email are skipped and counted. Photos are optional
   (JPG, PNG or WebP, up to 2 MB). The ballot paper locks once voting opens.
3. **Seats** — how many candidates each voter may mark (1–20). One seat gives
   radio buttons; more give checkboxes with a live counter.
4. **Voter cards** — download the QR card PDF, print it and cut the cards up.
   Print these *before* opening the ballot.
5. **Open voting** on the dashboard.
6. At the desk, open the system on the voting device at **Start voting**. A voter
   scans their card or types the access code, marks the ballot, and the device
   returns to a clean screen for the next person.
7. **Close voting**, read the count under **Results**, then **publish** it if you
   want the result on the public home page.

When a vote is recorded the device plays a short chime and shows a “Voted”
stamp — the same for every voter, with no names or numbers on screen — then
returns to the home screen after 20 seconds. Turn the device's volume up at
the desk.

**Clear the count** (type `RESET`) empties the ballot box after a practice run;
voters and candidates stay.

Old addresses still work: `/voterlogin.php`, `/admindashboard.php` and the other
`.php` pages redirect to their new equivalents.

## How the vote is protected

All of the original protections are kept:

- **The access code, not the voter ID, lets someone vote.** Random 10-character
  codes from an alphabet with no `0/O/1/I`.
- **One vote per card, even under load.** The vote is recorded in one MySQL
  transaction that locks the voter's row first (`SELECT … FOR UPDATE`). Tested
  with 6 and 25 simultaneous devices on one card: exactly one ballot each time.
- **The ballot is secret.** Ballot rows have no link to the voter, and the roll
  has no “voted at” timestamp.
- **The count is auditable.** `SELECT COUNT(*) FROM ballots` must equal
  `SELECT SUM(votes) FROM candidates`.
- **Limits are enforced on the server.** Over-voting, repeating a candidate,
  phantom candidates and blank ballots are refused whatever the client sends.
- bcrypt password hashes; a CSRF token on every state-changing request; every
  query parameterised; React escapes everything it prints; uploaded photos are
  checked by content and renamed by the server.

And, in the new architecture:

- Sessions are stored server-side in MySQL; the cookie is `HttpOnly`,
  `SameSite=Lax`, and `Secure` over HTTPS. The session ID changes at every
  sign-in and after every vote.
- Officer sign-in: 5 wrong passwords per session → 15-minute lock (as before),
  plus a per-network limit of 30 attempts per 15 minutes. Voter codes: 10 wrong
  codes → 10-minute lock on that device (as before).
- The uploads route serves only server-named image files, as images, with
  `nosniff` — the job `uploads/.htaccess` used to do.
- nginx sends a strict Content-Security-Policy, `X-Frame-Options: DENY` and
  related headers. MySQL is not reachable from outside Docker.
- The backend runs as an unprivileged user.

## Before using this for a real election

The same notes as before apply. **The QR scanner needs HTTPS** (or `localhost`):
browsers block the camera on plain `http://` over the LAN; voters can always
type the code instead. To serve over HTTPS, put a TLS-terminating proxy in front
of port 8080 and set `COOKIE_SECURE=true`. **Names in non-Latin scripts will not
print on the cards** — the Voter cards page lists them before you print.
**Anyone holding a card can vote with it** — hand cards out at the desk, and use
**New code** on the voters page if one goes missing.

---

## Run locally without Docker — one command

Needs **Node.js 20+** and a running **MySQL** (XAMPP's MySQL is fine).

```bash
npm start
```

Run it from the project folder. On the first run it creates `.env.local` with
XAMPP's defaults (user `root`, no password, database `online_election`),
installs the dependencies, checks that MySQL answers, starts the API on port
4000 and the React app on port 5173, and opens <http://localhost:5173> in your
browser. **Ctrl+C** stops both. Code changes reload automatically.

If your MySQL has a password, or a different user or port, edit `.env.local`
and run `npm start` again. If MySQL isn't running you get a plain message
saying so instead of a crash.

## Officers, desk assistants and passwords

The installer creates the first **returning officer**. Under **Officers**, a
returning officer adds more accounts, each with a role:

| | Returning officer | Desk assistant |
|---|---|---|
| Add, edit and import voters; new code for one voter | ✓ | ✓ |
| Print voter cards; see the desk code to unlock desks | ✓ | ✓ |
| Remove voters; new codes for everyone | ✓ | |
| Candidates, election stage, seats, publishing, clearing the count | ✓ | |
| Results before they are published | ✓ | |
| Officer accounts; new desk code | ✓ | |

Every request re-checks the account, so a change of role or switching an
account off takes effect immediately. A new account (or a password reset)
gets a **one-time password**, shown once; the person must choose their own
before doing anything else.

Passwords need at least 10 characters and must not contain the username;
they are stored as bcrypt hashes (cost 12; older hashes upgrade at the next
sign-in). Wrong passwords are limited per browser (5 per 15 minutes), per
network (30 per 15 minutes) and per account (10 per 15 minutes, from any
number of browsers). Changing a password signs that account out everywhere
else. Officer sessions end after 24 idle minutes or 12 hours in total. There
must always be at least one active returning officer.

## Access codes

**New code** on a voter's row replaces that one card. **Give everyone a new
code** (returning officer, type `NEW CODES`) replaces every voter's code in one
go — for example after a practice run. It is refused while voting is open,
because every printed card would stop working. Print new cards afterwards.

## Telugu

- Each voter can have a **name in Telugu** (form field, or a sixth CSV column
  `name_te`).
- On **Voter cards**, choose whether cards show the English name, the Telugu
  name, or both. Telugu is drawn by the browser with the bundled Noto Sans
  Telugu font, so vowel signs and conjuncts print correctly.
- Voters can switch the voting screens between **English** and **తెలుగు**
  (header button). Officer screens stay in English. Have a native speaker
  review the wording in `frontend/src/utils/i18n.js` before a real election.

## The voting desk (full screen, votes only on the desk)

Votes are accepted only on a device the returning officer has unlocked, so a
voter who sees the site's address cannot vote from their own phone.

1. On the **Dashboard**, the **Voting desk** panel shows the desk code as text
   and a QR code. Download the **officer desk card** PDF and keep it with you.
2. On the voting device, open the site and choose **Start voting**. It asks for
   the desk code. Enter or scan it: the device goes **full screen** (no
   address bar) and becomes a voting desk. It shows only the voting screens.
3. Voters scan their cards as usual. Confirmation is drawn on the page, so the
   desk stays in full screen between voters.
4. If anyone leaves full screen (Esc, a swipe, a reload), the desk is covered
   by **Voting desk paused** until the officer enters or scans the desk code.
5. To turn the desk back into a normal device, show the desk code at the
   desk's sign-in screen.

**Issue a new desk code** locks every desk at once and makes the old card stop
working. For testing, the dashboard can allow votes from any device.

Browsers always let a person leave full screen; that only pauses the desk. For
a fully locked device also use the system's kiosk feature: Android *screen
pinning*, iPad/iPhone *Guided Access* (iPhone Safari cannot go full screen
for web pages), or Chrome started with `--kiosk` on a laptop.

## Deploy: Vercel (website) + Render (API) + TiDB Cloud (database)

The browser only ever talks to Vercel; Vercel forwards `/api` and `/uploads`
to Render. That keeps the sign-in cookie first-party, so it works in every
browser.

**1. Render (API).** Push this branch to GitHub. On render.com choose
**New → Blueprint**, pick the repository and branch. Render reads
`render.yaml` and asks for `DB_HOST`, `DB_USER` and `DB_PASS` (your TiDB
details). When it is live, open `https://YOUR-SERVICE.onrender.com/readyz`; it
should say `{"ok":true}`.

**2. Point Vercel at it.** In `frontend/vercel.json`, replace
`YOUR-RENDER-SERVICE.onrender.com` (two places) with your Render address.
Commit and push.

**3. Vercel (website).** On vercel.com choose **Add New → Project**, import
the repository, set **Root Directory** to `frontend`, and deploy. Open the
Vercel address and run the installer (skip it if the TiDB database already
has your election).

Things to know:

- Render's free plan **sleeps after 15 minutes without visits**; the first
  visit then takes about a minute. Open the site a few minutes before voting
  starts. An open voting desk checks in every four minutes, which keeps it awake.
- Render's free disk is wiped on every restart, so `render.yaml` sets
  `PHOTO_STORAGE=database`: candidate photos are stored in MySQL. Photos
  uploaded before this setting was on need uploading again.
- `SESSION_SECRET` is generated by Render. Changing it signs everyone out.

## Use a cloud MySQL server instead of a local one

The app works with any hosted MySQL-compatible database. Put its details in
`.env.local` (for `npm start`) and turn on encryption:

```
DB_HOST=the-host-name-from-your-provider
DB_PORT=the-port (often 3306; TiDB Cloud uses 4000)
DB_USER=your-database-user
DB_PASS=your-database-password
DB_NAME=online_election
DB_SSL=true
DB_SSL_CA=             # path to the provider's CA file, only if it gives you one
```

Then `npm start` as usual, and run the installer once on the new database.
The connection is always certificate-checked; if the check fails you get a
plain message saying which setting to look at.

**TiDB Cloud Starter (free, MySQL-compatible).** Create a *Starter* instance,
press **Connect**, and copy the host, port (4000), user (looks like
`xxxxxxxx.root`) and a generated password. Leave `DB_SSL_CA` empty — its
certificate is publicly trusted. The app's tables, row locking and foreign key
all work on it.

**Aiven for MySQL.** Copy host, port, user (`avnadmin`) and password from the
service page, download the **CA certificate** next to them, and set
`DB_SSL_CA=path/to/ca.pem`. You can keep `DB_NAME=online_election`, or use the
`defaultdb` database it creates.

If the connection times out, the network you are on may block outgoing
database ports (common on college networks); try another network.

To move an existing election onto the cloud database, use the import script
with `NO_DOCKER=1` and the same `DB_*` values (see “Moving an existing election”).

## Tests

**API tests** (113 checks; each file uses its own throw-away database):

```bash
cd backend
TEST_DB_HOST=127.0.0.1 TEST_DB_USER=root TEST_DB_PASS=... npm test
```

| File | What it covers |
|---|---|
| `01-end-to-end` | Port of the original 43-check walkthrough: install, access control, the roll, candidates, opening, voting, double voting, results privacy, closing, clearing |
| `02-ballot-integrity` | Over-voting, vote stuffing, phantom candidates, blank and junk ballots, locked ballot paper |
| `03-concurrency` | One card on 6 and on 25 devices casting at the same instant |
| `04-csv-import` | An Excel-saved file: BOM, CRLF, quoted commas, accents, blank lines, duplicates |
| `05-security` | Uploads route, 2 MB limit, photo replacement, access-code leakage, lockouts, PHP-era password hashes |
| `06-units` | PHP-compatible helpers (CSV parsing, `(int)`, `round()`) |

**Browser walkthrough** (37 checks, a whole election through the UI, needs a
*fresh* database):

```bash
npm i -D playwright && npx playwright install chromium
BASE_URL=http://localhost:8080 node e2e/ui-walkthrough.mjs
```

---

## API

All endpoints are under `/api`, take and return JSON (uploads use
`multipart/form-data`), and require the `X-CSRF-Token` header (from
`GET /api/csrf`) on every non-GET request.

| Method & path | Original page | Who |
|---|---|---|
| `GET /csrf` | — | anyone |
| `GET /setup`, `POST /setup` | setup.php | anyone, until an officer exists |
| `GET /meta` | header.php / footer.php | anyone |
| `GET /home` | index.php | anyone |
| `GET /admin/session`, `POST /admin/login`, `POST /admin/logout` | adminlogin.php, adminlogout.php | anyone |
| `GET /admin/dashboard` | admindashboard.php | officer |
| `POST /admin/election/status` · `/seats` · `/publish` · `/reset` | admindashboard.php | officer |
| `GET /admin/voters?q=&page=`, `GET /admin/voters/:id` | managevoter.php | officer |
| `POST /admin/voters`, `PUT /admin/voters/:id`, `DELETE /admin/voters/:id` | managevoter.php | officer |
| `POST /admin/voters/:id/recode`, `POST /admin/voters/import` (field `csv`) | managevoter.php | officer |
| `GET /admin/candidates`, `GET /admin/candidates/:id` | managecandidate.php | officer |
| `POST /admin/candidates`, `PUT /admin/candidates/:id` (field `photo`), `DELETE /admin/candidates/:id` | managecandidate.php | officer |
| `GET /admin/cards` | generateQR.php | officer |
| `GET /results?limit=` | results.php | officer, or anyone once published |
| `GET /vote/signin`, `POST /vote/signin` `{code}` | voterlogin.php | anyone while open |
| `GET /vote/ballot` | voterpanel.php | signed-in voter |
| `POST /vote/cast` `{candidate: id \| [ids]}` | castvote.php | signed-in voter |
| `GET /vote/receipt` | votesuccess.php | once, after a vote |
| `POST /vote/leave` | leaveballot.php | anyone |

Also: `GET /healthz` (liveness) and `GET /readyz` (MySQL reachable) on the
backend, and `GET /uploads/<file>` for candidate photos.

Typical replies: `401 {redirect:'/admin/login'}` for a stranger on an officer
route, `419` for a missing/expired CSRF token, `422`/`409` with `flash`
messages for refused actions, `503 {code:'NOT_SETUP'|'DB_DOWN'}` when the
system cannot run.

---

## If something goes wrong

**“Not set up yet”** — the installer hasn't run. Follow **Run the installer**.

**“MySQL is not answering”** — `docker compose ps` should show `db` as healthy.
If it is, `DB_USER`/`DB_PASS` in `.env` don't match the database. Note that
MySQL only reads `MYSQL_*` passwords when the volume is first created: if you
change them later, either change them inside MySQL too or start over with
`docker compose down -v` (this deletes the data).

**“The election server is not answering”** — the backend container is down:
`docker compose logs backend`.

**`docker compose up` says a variable is required** — copy `.env.example` to
`.env` and fill it in.

**Candidate photos don't appear after importing** — make sure you passed the old
`uploads` folder to the import script; it only copies files named `cand_*`.

**The QR scanner does not start** — see the HTTPS note above. Typing the code
always works.

**A voter cannot get in** — check the roll. If they show as voted, that is
deliberate. If a card was lost, use **New code**.

**The count looks wrong** — compare `SELECT COUNT(*) FROM ballots` with
`SELECT SUM(votes) FROM candidates`:
`docker compose exec db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"'`.

## Verification status

Verified in a Linux sandbox: the API suite (113/113) on MariaDB 10.11 and on
MySQL 8.0 using the `caching_sha2_password` authentication MySQL 8.4 uses by
default; the browser walkthrough (37/37) through nginx with the production
build, the production API and MySQL 8.0; data and sessions surviving a restart
of MySQL and the API; and the legacy import with a database created by the PHP
version. The original PHP suite was run first as a baseline (43/43).

**Not run there: `docker compose up` itself**, because Docker was not available
in that sandbox. Each container's contents were exercised individually — the
nginx config rendered by `envsubst` exactly as the nginx image does, the
backend with `NODE_ENV=production` — but the first real `docker compose up
--build` should be treated as the final check. Please report anything that
fails there.
