'use strict';
/**
 * v3 foundation: migrations from a PHP-era database with real data, several
 * elections kept apart, the UTC lock fix, and sealed online results.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { start, stop, sql, Client, flashText, dbName } = require('./helpers');

let officer;
before(async () => {
  await start();
  /* A live PHP-era election: voting open, two seats, results public, one ballot cast. */
  const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASS, multipleStatements: true });
  const hash = `$2y$${bcrypt.hashSync('old-officer-pass', 10).slice(4)}`;
  await c.query(`CREATE DATABASE \`${dbName}\`; USE \`${dbName}\`;
    CREATE TABLE admin (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL UNIQUE, password VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB;
    CREATE TABLE voters (id INT AUTO_INCREMENT PRIMARY KEY, voterid VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other', email VARCHAR(120) DEFAULT NULL, phone VARCHAR(20) DEFAULT NULL, qr_token CHAR(10) NOT NULL UNIQUE, isvoted TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    CREATE TABLE candidates (id INT AUTO_INCREMENT PRIMARY KEY, voterid VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, email VARCHAR(120) DEFAULT NULL, phone VARCHAR(20) DEFAULT NULL, gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other', photo VARCHAR(255) DEFAULT NULL, votes INT NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    CREATE TABLE ballots (id INT AUTO_INCREMENT PRIMARY KEY, candidate_id INT NOT NULL, cast_at DATETIME NOT NULL, CONSTRAINT fk_ballot_candidate FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    CREATE TABLE settings (skey VARCHAR(50) PRIMARY KEY, svalue VARCHAR(255) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    INSERT INTO admin (name, password) VALUES ('officer', '${hash}');
    INSERT INTO voters (voterid, name, qr_token, isvoted) VALUES ('V001','Anita Raman','AAAAAAAAA2',1),('V002','Bhaskar Nair','BBBBBBBBB2',0);
    INSERT INTO candidates (voterid, name, votes) VALUES ('V001','Anita Raman',1);
    INSERT INTO ballots (candidate_id, cast_at) VALUES (1, '2026-11-01 10:00:00');
    INSERT INTO settings VALUES ('election_status','open'),('votes_per_voter','2'),('results_public','1');`);
  await c.end();
  officer = new Client();
  await officer.get('/api/setup'); // first request runs the migrations
});
after(stop);

test('a PHP-era database with a live election is migrated without losing anything', async (t) => {
  await t.test('every migration is recorded', async () => assert.equal(await sql('SELECT GROUP_CONCAT(version ORDER BY version) FROM schema_migrations'), '1,2,3'));
  await t.test('election #1 keeps the old state', async () => {
    assert.equal(await sql('SELECT CONCAT(mode, ",", status, ",", votes_per_voter, ",", results_public) FROM elections WHERE id = 1'), 'local,open,2,1');
  });
  await t.test('every voter, candidate and ballot belongs to election #1', async () => {
    for (const tb of ['voters', 'candidates', 'ballots']) assert.equal(await sql(`SELECT COUNT(*) FROM ${tb} WHERE election_id <> 1`), '0', tb);
    assert.equal(await sql('SELECT COUNT(*) FROM voters'), '2');
    assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');
  });
  await t.test('the old officer keeps every permission (super admin) and the PHP password works', async () => {
    assert.equal(await sql("SELECT role FROM admin WHERE name='officer'"), 'super_admin');
    const r = await officer.post('/api/admin/login', { username: 'officer', password: 'old-officer-pass' });
    assert.equal(r.status, 200);
  });
  await t.test('the old settings rows are kept for rollback', async () => assert.equal(await sql("SELECT svalue FROM settings WHERE skey='election_status'"), 'open'));
  await t.test('the existing count is still correct', async () => {
    const r = await officer.get('/api/results');
    assert.equal(r.data.rows.find((x) => x.voterid === 'V001').votes, 1);
    assert.equal(r.data.totalMarks, 1);
  });
  await t.test('an existing card still votes', async () => {
    await officer.post('/api/admin/desk/required', { required: '0' });
    const v = new Client();
    await v.post('/api/vote/signin', { code: 'BBBBBBBBB2' });
    const cast = await v.post('/api/vote/cast', { candidate: 1 });
    assert.equal(cast.data.redirect, '/vote-success');
    assert.equal(await sql('SELECT COUNT(*) FROM ballots WHERE election_id = 1'), '2');
  });
});

test('migrations are idempotent and the development rollback works', async () => {
  const db = require('../config/db');
  const m = require('../migrations');
  assert.deepEqual(await m.migrate(db.getPool()), []); // nothing left to do
  await m.rollback(db.getPool(), 2); // drop the online tables
  assert.equal(await sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'online_ballots'"), '0');
  assert.deepEqual(await m.migrate(db.getPool()), [3]);
  assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '2');
});

let e2;
test('a second LOCAL election is kept completely apart', async (t) => {
  await sql("INSERT INTO elections (name, mode, status, desk_required) VALUES ('Sports committee', 'local', 'setup', 1)");
  e2 = Number(await sql("SELECT id FROM elections WHERE name = 'Sports committee'"));
  const sel = await officer.post(`/api/admin/elections/${e2}/select`, {});
  assert.equal(sel.data.working, e2);

  await t.test('the same voter ID can be on both rolls', async () => {
    const r = await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' });
    assert.equal(r.status, 201);
    assert.equal((await officer.get('/api/admin/voters')).data.total, 1); // only this election's roll
  });
  await t.test('an officer cannot edit another election\'s voter by id (IDOR)', async () => {
    const otherId = await sql("SELECT id FROM voters WHERE election_id = 1 AND voterid = 'V002'");
    await officer.put(`/api/admin/voters/${otherId}`, { voterid: 'V002', name: 'Changed' });
    assert.equal(await sql(`SELECT name FROM voters WHERE id = ${otherId}`), 'Bhaskar Nair');
    assert.equal((await officer.get(`/api/admin/voters/${otherId}`)).data.voter, null);
  });
  await t.test('each election has its own desk code, and a desk serves only its election', async () => {
    await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' });
    await officer.post('/api/admin/election/status', { election_status: 'open' });
    const code2 = (await officer.get('/api/admin/desk')).data.code;
    await officer.post('/api/admin/elections/1/select', {});
    const code1 = (await officer.get('/api/admin/desk')).data.code;
    assert.notEqual(code1, code2);

    const desk = new Client();
    await desk.post('/api/desk/unlock', { code: code2 });
    assert.equal((await desk.get('/api/meta')).data.election.name, 'Sports committee');
    const wrong = await desk.post('/api/vote/signin', { code: 'AAAAAAAAA2' }); // election #1 card
    assert.match(wrong.data.error, /different election/);
    const card = await sql(`SELECT qr_token FROM voters WHERE election_id = ${e2}`);
    await desk.post('/api/vote/signin', { code: card });
    const cid = Number(await sql(`SELECT id FROM candidates WHERE election_id = ${e2}`));
    assert.equal((await desk.post('/api/vote/cast', { candidate: cid })).data.redirect, '/vote-success');
  });
  await t.test('a ballot for another election\'s candidate is refused', async () => {
    await sql(`INSERT INTO voters (election_id, voterid, name, qr_token) VALUES (${e2}, 'V009', 'Ninth', 'ZZZZZZZZZ9')`);
    await sql(`UPDATE elections SET desk_required = 0 WHERE id = ${e2}`);
    const v = new Client();
    await v.post('/api/vote/signin', { code: 'ZZZZZZZZZ9' });
    const r = await v.post('/api/vote/cast', { candidate: 1 }); // candidate 1 belongs to election #1
    assert.match(flashText(r), /no longer standing/);
  });
  await t.test('counts stay separate', async () => {
    assert.equal(await sql(`SELECT COUNT(*) FROM ballots WHERE election_id = ${e2}`), '1');
    assert.equal(await sql('SELECT COUNT(*) FROM ballots WHERE election_id = 1'), '2');
    assert.equal(await sql('SELECT votes FROM candidates WHERE id = 1'), '2');
  });
});

test('an online election\'s results are sealed until voting ends, for everyone', async () => {
  await sql("INSERT INTO elections (name, mode, status, voting_starts_at, voting_ends_at) VALUES ('Online poll', 'online', 'open', UTC_TIMESTAMP() - INTERVAL 1 HOUR, UTC_TIMESTAMP() + INTERVAL 1 HOUR)");
  const id = await sql("SELECT id FROM elections WHERE name = 'Online poll'");
  await officer.post(`/api/admin/elections/${id}/select`, {});
  const sealed = await officer.get('/api/results');
  assert.equal(sealed.status, 403);
  assert.equal(sealed.data.code, 'SEALED');
  await sql(`UPDATE elections SET voting_ends_at = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE id = ${id}`);
  const open = await officer.get('/api/results');
  assert.equal(open.status, 200);
  assert.equal(open.data.mode, 'online');
  assert.equal(open.data.status, 'closed');
});

test('an account lock lasts 15 minutes in UTC, whatever the server time zone (bug fix)', async () => {
  await sql("INSERT INTO admin (name, password, role) VALUES ('tz.check', ?, 'assistant')", [bcrypt.hashSync('a-long-password-1', 4)]);
  for (let i = 0; i < 10; i++) await new Client().post('/api/admin/login', { username: 'tz.check', password: `wrong-${i}-xxxxxx` });
  const mins = Number(await sql("SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), locked_until) FROM admin WHERE name = 'tz.check'"));
  assert.ok(mins > 14 * 60 && mins <= 15 * 60, `lock is ${mins} s`);
});
