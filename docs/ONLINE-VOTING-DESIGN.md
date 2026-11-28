# VSSTOVS v3 — Local and Online elections: analysis and design

Status: **Phases 1–3 complete; Phase 4 foundation complete; online accounts and voting next.** The
checklist at the end is the source of truth for what is built and tested.

---

## Phase 1 — What exists today (v2.3)

**One election per installation.** The election's state lives in the
`settings` table (`election_status`, `votes_per_voter`, `results_public`,
`desk_code`, `desk_epoch`, `desk_required`). `voters`, `candidates` and
`ballots` have no election column: there is exactly one roll, one ballot
paper and one ballot box.

**Local voting workflow** (must not change):
roll (`voters`, with a secret 10-character `qr_token` per voter) → QR cards →
officer unlocks a *voting desk* with the desk code → voter scans the card →
ballot → one transaction locks the voter row (`SELECT … FOR UPDATE`), checks
`isvoted`, validates candidates, inserts one `ballots` row per mark (no voter
reference), increments `candidates.votes`, sets `isvoted = 1` → receipt with no
details. Results: rank by `candidates.votes`, ties share a place; private
until published.

**Staff accounts** (`admin`): roles `officer` (everything) and `assistant`
(roll, cards, desk); bcrypt; one-time passwords; per-session, per-IP and
per-account throttles; `session_version` signs out other browsers; 12-hour
sessions. Sessions are server-side in MySQL; CSRF token on every write.

**Tests:** 148 API checks, 56 browser checks.

**Bug found during this analysis:** `admin.locked_until` and
`last_login_at` are written from the Asia/Kolkata wall clock but compared
with `UNIX_TIMESTAMP()` in the database's own time zone. On a UTC database
(TiDB Cloud, most hosts) a 15-minute account lock lasts about 5 h 45 min.
Fixed in v3: every security timestamp is written and compared in UTC by the
database (`UTC_TIMESTAMP()`).

---

## Conflicts between the brief and the existing system, and the decisions taken

| # | Brief asks for | Existing behaviour | Decision |
|---|---|---|---|
| C1 | Many elections, each LOCAL or ONLINE, with per-election eligibility | Exactly one election, state in `settings` | New `elections` table. A migration turns the current state into **election #1 (LOCAL)** and tags every existing voter, candidate and ballot with it. The old `settings` rows are left in place (not deleted) for rollback. |
| C2 | Roles SUPER ADMIN / ELECTION OFFICER / VOTER | Roles `officer` (all powers) and `assistant` | Existing `officer` accounts become **`super_admin`** — the only role that keeps *all* of today's powers, so nobody loses access. A new **`officer`** role = election officer (everything except staff accounts, audit log and global settings). `assistant` is unchanged. Online voters are a separate account type (`voter_accounts`), never in `admin`. |
| C3 | Results "calculated from verified ballot records" | Results read the running total `candidates.votes` | LOCAL keeps the running total (existing logic, kept in step with `ballots` inside the same transaction) and the dashboard can verify `COUNT(ballots) = SUM(votes)`. ONLINE results are counted only from `online_ballots`. |
| C4 | Officers see voting statistics while ONLINE voting runs | Officers see live candidate totals during LOCAL voting | For ONLINE elections live totals would let an officer who watches *who* has just voted (participation) see *which* total moved — breaking ballot secrecy. **ONLINE totals are sealed until voting ends**, for every role, enforced by the API. Turnout and who-has-voted remain visible. LOCAL keeps today's behaviour (documented risk). |
| C5 | Automatic open/close by schedule | LOCAL is opened and closed by hand | LOCAL keeps manual control. ONLINE: the officer *publishes* the election (status `open`) and the server allows votes only while `voting_starts_at ≤ UTC now < voting_ends_at`; after the end it is closed for every purpose. |
| C6 | "Voter registration" with password | LOCAL voters never have passwords; the card is the credential | LOCAL voters stay card-based. Online accounts are new, separate records; approval is **per election** (`election_registrations`). |
| C7 | Old single-election API paths | `/api/admin/voters` etc. operate on "the" election | Kept. They now act on the officer's **working election** (chosen in a switcher, stored in the session, checked on every request). Local voting resolves the election from the voter's card (codes are unique across all elections) and the desk. |

---

## Phase 2 — Architecture

### Election modes, side by side

| | LOCAL (unchanged) | ONLINE (new) |
|---|---|---|
| Who may vote | Voters on this election's roll | Accounts with an **approved** registration for this election |
| Credential | QR card (`qr_token`) | Email/username + password (bcrypt), verified email |
| Where | Unlocked voting desk only | Any device |
| When | Officer opens/closes | Server-enforced schedule (UTC) |
| One vote | Row lock on `voters` + `isvoted` | `online_participation` primary key `(election_id, account_id)` inside the vote transaction |
| Ballot store | `ballots` (int id, cast time — existing) | `online_ballots` (random 128-bit id, date only, no account) |
| Results visible | Officer any time; public when published | Nobody until voting ends; then officer; public when published |

The two never cross: local-voting endpoints refuse an ONLINE election and
online endpoints refuse a LOCAL one, on the server.

### Ballot secrecy (ONLINE)

- **Identity/eligibility** lives in `voter_accounts`, `election_registrations`.
- **Participation** is one row per (election, account) in `online_participation`
  with **no timestamp and no ballot reference**. Its primary key is the
  one-person-one-vote guarantee: a second insert fails inside the transaction.
- **Selections** live in `online_ballots`: random id (so storage order does
  not reveal casting order), election, candidate, and the **date only**.
- Live totals are sealed until the end (C4), so watching participation cannot
  be matched to a moving total.
- No API, report or log contains a selection with an identity. The audit log
  records "vote cast in election 7", never the choice.

What this is **not**: cryptographic anonymity. A database administrator with
query logs, binary logs or network timing could still correlate a
participation insert with a ballot insert. Removing that needs mix-nets or
homomorphic tallying and an independent review; it is out of scope, and the
documentation says so.

### Accounts and sessions

- Staff and voters share the server-side session store but use separate
  session keys; each request re-reads the account (active, `session_version`).
- Passwords: bcrypt cost 12 (Argon2id would need a native module that the
  free hosts do not build reliably; bcrypt at cost 12 meets the brief's
  "appropriately configured bcrypt"). Max 72 bytes, min 10 chars, not
  containing the username/email, not common.
- Login errors are generic. Throttles: per browser, per IP, per account
  (lock 15 min after 10 failures), all in UTC.
- Reset / verification tokens: 32 random bytes, only the SHA-256 stored,
  single use, 30-minute (reset) / 24-hour (verify) expiry; a reset bumps
  `session_version`, signing out every session.
- Registration and "forgot password" answer identically whether or not the
  email exists.
- Cookies: HttpOnly, SameSite=Lax, Secure in production; nothing in
  localStorage except the display language.

### Authorization matrix (enforced by the API)

| Action | super_admin | officer | assistant | voter |
|---|---|---|---|---|
| Staff accounts, audit log, global settings | ✓ | | | |
| Create/edit/open/close elections, candidates, results | ✓ | ✓ | | |
| Approve/reject online registrations | ✓ | ✓ | | |
| Local roll, cards, desk code, one new code | ✓ | ✓ | ✓ | |
| Own account, own registrations, vote | | | | ✓ |

IDOR: every id from the client is re-checked against the election it must
belong to (`… WHERE id = ? AND election_id = ?`).

### Email

`nodemailer` over SMTP from environment variables (`SMTP_URL`, `MAIL_FROM`).
Without SMTP: in development the message (including links) is written to
the server log; in production email features degrade (verification is not
required, password reset is done by an officer) and the dashboard says so.

### Audit log

`audit_log` rows are append-only from the application, timestamped in UTC,
and **hash-chained**: `hash = SHA-256(prev_hash ‖ canonical row)`. A
super-admin "verify" re-computes the chain and reports the first broken row.
Never logged: passwords, tokens, selections.

---

## Schema changes (Phase 3)

Versioned, idempotent migrations in `backend/migrations/`, recorded in
`schema_migrations`, run under an advisory lock at start-up.

| # | Migration | What it does |
|---|---|---|
| 001 | staff-and-telugu | Columns added in v2.3 (`admin.role…`, `voters.name_local`) — previously applied ad hoc at start-up |
| 002 | elections | `elections` table; election #1 from `settings`; `election_id` on `voters`, `candidates`, `ballots`; per-election unique keys; `super_admin` role |
| 003 | online-voting | `voter_accounts`, `election_registrations`, `online_participation`, `online_ballots`, `account_tokens`, `audit_log` |

```mermaid
erDiagram
  elections ||--o{ voters : "local roll"
  elections ||--o{ candidates : "ballot paper"
  elections ||--o{ ballots : "local ballot box"
  elections ||--o{ election_registrations : "online eligibility"
  elections ||--o{ online_participation : "who voted (no time)"
  elections ||--o{ online_ballots : "online ballot box (no identity)"
  candidates ||--o{ ballots : ""
  candidates ||--o{ online_ballots : ""
  voter_accounts ||--o{ election_registrations : ""
  voter_accounts ||--o{ online_participation : ""
  voter_accounts ||--o{ account_tokens : "reset / verify"
  admin ||--o{ election_registrations : "decided_by"
```

**Rollback.** The supported rollback is the backup taken before upgrading
(`mysqldump`), restored with the previous release. Each migration also has a
`down` step that removes what it added and restores election #1's state into
`settings`; running it **discards online-voting data** and any elections after
#1, which is why the backup is the primary path.

---

## Delivery plan and checklist

| Phase | Item | State |
|---|---|---|
| 3 | Migration runner, 001–003, upgrade test from a PHP-era database with a live election | **done, tested** |
| 3 | UTC timestamps for security fields (bug fix) | **done, tested** |
| 4 | Existing API scoped to elections; all 148 existing checks green; isolation and IDOR tests | **done, tested (165/165 API, 56/56 browser)** |
| 4 | Super admin role; working-election switcher; sealed online results | **done, tested** |
| 4 | Elections API (create/edit/publish/close, schedule) | planned |
| 4 | Voter accounts: register, verify, login/logout, forgot/reset/change | planned |
| 4 | Registration approval API, exports | planned |
| 4 | Online ballot + vote transaction, sealed results | planned |
| 4 | Audit log with hash chain, verify endpoint | planned |
| 4 | Email (SMTP + dev fallback), notifications | planned |
| 5 | Officer UI: election switcher, elections, approvals, monitoring | planned |
| 5 | Voter portal: register, login, dashboard, ballot, confirm | planned |
| 5 | Super-admin UI: staff, audit log | planned |
| 6 | Tests for the 20 scenarios in the brief + security tests | planned |
| 7 | README, API reference, deployment (local / LAN / online HTTPS) | planned |
