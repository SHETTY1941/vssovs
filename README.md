# VSSTOVS Committee Election

A voting system for a committee election: the officer builds the roll, prints a QR
card for each voter, opens the ballot, and voters cast their vote by scanning their
card. Runs on XAMPP or any PHP 8 + MySQL machine.

**It needs no internet.** Every script, style and font is bundled, so it works on a
hall network with no connection.


## Quick start (XAMPP)

Three steps. Everything else in this file is optional detail.

1. Unzip this folder into `C:\xampp\htdocs\` so you have `htdocs\vsstovs`
2. Start **Apache** and **MySQL** in the XAMPP control panel
3. Open <http://localhost/vsstovs/setup.php> and pick the officer's password

That's it — the installer builds the database itself. `config.php` already matches
XAMPP's defaults (`root`, no password), so there is nothing to edit unless you have
set a MySQL password.

The installer locks itself once an officer exists, so leaving it in place is safe,
though deleting it afterwards is tidier.


## No XAMPP? Run it in the browser

If you don't want to install anything, push this to GitHub and open it in a
**Codespace** — a Linux machine in your browser with Apache, PHP and MariaDB
already wired together by the files in this repo.

1. Push the folder to a GitHub repository
2. **Code → Codespaces → Create codespace on main**
3. Wait for it to build, then open the forwarded port and go to `/setup.php`

Free personal accounts get 120 core-hours a month, roughly 60 hours of runtime.
Stop the codespace when you're done — it keeps counting while it runs.

**With Docker instead:**

```
docker compose up
```

Then <http://localhost:8080/setup.php>. Same containers as the Codespace.

Both routes run **real Apache**, so the `.htaccess` protections apply — which is
not true of PHP's built-in server.

---

## Apache must have AllowOverride All

This is tested, not theoretical. With `AllowOverride None`, Apache ignores every
`.htaccess` in this project, and **a PHP file placed in `uploads/` will execute**.
The upload form already blocks that (it verifies the real image type and renames
the file), but the folder rule is the second lock on the same door and you want
both.

The bundled `Dockerfile` sets `AllowOverride All` for you. On XAMPP it is already
the default. On shared hosting it is normally on; if you are configuring Apache
yourself, check the `<Directory>` block for your web root.

Your database password does not leak either way — Apache hands `.php` files to
PHP, which executes `config.php` and returns nothing. Fetching it directly gives
0 bytes, with or without `.htaccess`.

---

## Setting it up in detail

1. Copy this folder into your web root — `C:\xampp\htdocs\vsstovs` on Windows,
   `/opt/lampp/htdocs/vsstovs` on Linux.
2. Start **Apache** and **MySQL** in the XAMPP control panel.
3. Open <http://localhost/vsstovs/setup.php> and choose the officer's username and
   password. This creates the database and its tables for you — you do not need to
   touch phpMyAdmin. If you already had an `online_election` database from an
   earlier version, it upgrades it and keeps your rows.
4. **Delete `setup.php`.** It locks itself once an officer exists, but deleting it is
   cleaner.

If MySQL uses a password on your machine, put it in `config.php` before step 3.

---

## Running an election

Everything is driven from **Dashboard**, which shows the current stage at the top.

| Stage | What voters see | What the officer does |
|---|---|---|
| **Not started** | "Voting has not opened yet" | Build the roll, add candidates, print cards |
| **Voting open** | The sign-in page and the ballot | Watch turnout |
| **Voting closed** | "The ballot is closed" | Read the count, then publish it |

1. **Voters** — add them one at a time, or paste a CSV. The format is
   `voterid,name,gender,email,phone`; `voters-sample.csv` is a working example.
   Duplicate voter IDs are refused.
2. **Candidates** — a candidate must already be on the roll, since committee
   candidates are members. Photos are optional (JPG, PNG or WebP, up to 2 MB).
3. **Seats** — set how many candidates each voter may mark. One seat gives radio
   buttons; two or more give checkboxes with a live counter.
4. **Voter cards** — download the QR card PDF, print it and cut the cards up. Each
   card carries the voter's name, ID, QR code and a printed 10-character access
   code. Print these *before* opening the ballot.
5. **Open voting** on the dashboard.
6. At the desk, open <http://localhost/vsstovs/> on the voting device and leave it
   there. A voter scans their card or types the access code, marks the ballot, and
   the device returns to the sign-in screen for the next person.
7. **Close voting**, read the count under **Results**, then **publish** it if you
   want the result on the public home page.

To rerun a practice election, use **Clear the count** on the dashboard. It empties
the ballot box, zeroes the totals and lets everyone vote again. Voters and
candidates stay.

---

## How the vote is protected

- **The access code, not the voter ID, is what lets someone vote.** Voter IDs are
  usually sequential and easy to guess. Each card gets a random 10-character code
  from an alphabet with no `0/O/1/I`, so it can be read aloud without confusion.
- **One vote per card, even under load.** Recording a vote happens inside a single
  transaction that locks the voter's row first. Six devices sharing one card and
  pressing "cast" at the same instant produce exactly one ballot — this is tested.
- **The ballot is secret.** Ballots are stored with no reference back to the voter,
  and the roll deliberately has no "voted at" timestamp. Otherwise anyone with
  database access could line up the two tables and see how each person voted. The
  roll records only *that* a person voted, never *what* they chose.
- **The count is auditable.** `SELECT COUNT(*) FROM ballots` must always equal
  `SELECT SUM(votes) FROM candidates`. If they ever disagree, something is wrong.
- **The limits are enforced on the server.** Marking more candidates than allowed,
  submitting the same candidate repeatedly, voting for a candidate who is not
  standing, or sending an empty ballot are all refused even with JavaScript
  disabled or the form edited by hand.
- Passwords are bcrypt hashes; every form carries a CSRF token; every value printed
  to the page is escaped; every query uses a prepared statement; uploaded photos are
  renamed by the server after their real image type is verified, and the uploads
  folder is barred from executing anything.

---

## Files

```
index.php            Public home page: turnout, or the result once published
setup.php            First-run installer — delete after setup
config.php           Database credentials and app settings. The only file to edit.
schema.sql           The table structure, for reference or phpMyAdmin

adminlogin.php       Officer sign-in (rate-limited)
admindashboard.php   Stage, turnout, seats, publish, clear the count
managevoter.php      The roll: add, edit, delete, CSV import, reissue a card
managecandidate.php  Candidates, with photos
generateQR.php       Printable QR voter cards (PDF)
results.php          The count. Private until published.
adminlogout.php

voterlogin.php       Scan a QR card or type the access code
voterpanel.php       The ballot paper
castvote.php         Records the vote in one transaction
votesuccess.php      Confirmation, then back to sign-in
leaveballot.php      Abandons an unmarked ballot

includes/            bootstrap, db, shared helpers, page header and footer
assets/styles.css    All styling
assets/fonts/        Bundled webfonts
assets/vendor/       jsPDF, jspdf-autotable, qrcode, html5-qrcode
uploads/             Candidate photos (execution blocked by .htaccess)
```

---

## Before using this for a real election

Two things are worth knowing:

**The QR scanner needs HTTPS.** Browsers only allow camera access on `https://` or
on `localhost`. On the voting device itself, `http://localhost/vsstovs/` works
fine. If voters use their own phones over the hall wifi, the camera will be blocked
until the site has a certificate — they can still type the access code, which always
works.

**Names in non-Latin scripts will not print on the cards.** The PDF library draws
with a built-in Latin-1 font, so a name in Devanagari, Gujarati, Tamil, Arabic or
Chinese comes out as unreadable symbols on the printed card. The **Voter cards** page
detects these names and warns you, listing which ones are affected, before you print
a stack of them. The QR code and access code are unaffected — they only ever carry
Latin characters, so those voters can still sign in and vote normally. If the printed
name matters, add a Latin spelling to the roll.

**Anyone holding a card can vote with it.** That is true of paper ballots too, and
it is why the officer should hand each card to its owner at the desk rather than
distributing them in advance. If a card goes missing before the ballot opens, use
**Reissue card** on the voters page: it generates a new code and voids the old one.

---

## If something goes wrong

**"MySQL is not answering"** — MySQL is not running. Press **Start** next to MySQL
in the XAMPP control panel. If it is already running, the username or password in
`config.php` is wrong.

**"Not set up yet"** — the installer has not been run. Open `setup.php`.

**"This needs PHP 8.0 or newer"** — your XAMPP is too old. Install a current version.

**Candidate photos show as broken images** — the `uploads` folder needs to be
writable by the web server. On Linux: `chmod 775 uploads`.

**The QR scanner does not start** — see the HTTPS note above. Voters can type the
code printed on the card instead.

**A voter cannot get in** — check the roll. If they already show as voted, they
cannot vote again; that is deliberate. If a card was lost, reissue it.

**The count looks wrong** — compare `SELECT COUNT(*) FROM ballots` with
`SELECT SUM(votes) FROM candidates`. They should match.

---

## How this was tested

`tests/` holds the suite used to check this build. It boots MySQL and a web server,
then drives a whole election over HTTP. **80 checks, all passing.**

```
bash tests/run-all.sh
```

| Suite | Checks | What it covers |
|---|---|---|
| `end-to-end.sh` | 43 | Install, access control, the roll, candidates, opening and closing, voting, double voting, results privacy, clearing the count |
| `ballot-integrity.sh` | 10 | Over-voting, vote stuffing, phantom candidates and blank ballots, all with JavaScript bypassed |
| `csv-import.sh` | 11 | An Excel-saved file: byte-order mark, CRLF endings, a quoted comma inside a name, accents, blank lines, duplicate rows |
| `apache-htaccess.sh` | 15 | Under real Apache: `config.php` and `includes/` unreachable, planted web shells in `uploads/` refused, genuine photos still served |
| `concurrency.sh` | 1 | One card signed in on six devices, all casting at the same instant — exactly one ballot results |

The concurrency test is the one worth re-running if you change anything about how a
vote is recorded. It is the check that a double vote is impossible rather than merely
unlikely.
