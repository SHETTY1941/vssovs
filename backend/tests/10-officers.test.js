'use strict';
/** Officer accounts, roles, passwords, lockout, and the PHP-era database upgrade. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { start, stop, sql, Client, flashText, OFFICER, dbName } = require('./helpers');

let officer;
before(async () => {
  await start();
  /* A database exactly as the PHP version left it: old admin and voters tables. */
  const c = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASS, multipleStatements: true });
  await c.query(`CREATE DATABASE \`${dbName}\`; USE \`${dbName}\`;
    CREATE TABLE admin (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL UNIQUE, password VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB;
    CREATE TABLE voters (id INT AUTO_INCREMENT PRIMARY KEY, voterid VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other', email VARCHAR(120) DEFAULT NULL, phone VARCHAR(20) DEFAULT NULL, qr_token CHAR(10) NOT NULL UNIQUE, isvoted TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  await c.end();
  officer = new Client();
  await officer.get('/api/setup'); // first request upgrades the old tables
  await officer.post('/api/setup', { ...OFFICER, confirm: OFFICER.password });
  await officer.post('/api/admin/login', OFFICER);
  await officer.post('/api/admin/desk/required', { required: '0' });
});
after(stop);

test('an old PHP database is upgraded in place', async () => {
  assert.equal(await sql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'admin' AND column_name IN ('role','active','must_change_password','session_version','failed_logins','locked_until','last_login_at')"), '7');
  assert.equal(await sql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'voters' AND column_name = 'name_local'"), '1');
  assert.equal(await sql("SELECT role FROM admin WHERE name = 'officer'"), 'super_admin'); // kept every permission
});

test('weak passwords are refused by the installer rules', async () => {
  const s = new Client();
  const r = await s.post('/api/setup', { username: 'x', password: 'short', confirm: 'short' });
  assert.equal(r.status, 409); // already installed — and the rules are unit-checked below
  const { check } = require('../services/passwordService');
  assert.ok(check('short').length);
  assert.ok(check('officer-2026!', 'officer').some((p) => /username/.test(p)));
  assert.ok(check('aaaaaaaaaaaa').length);
  assert.deepEqual(check('blue-river-lamp-42', 'meera'), []);
});

let assistant; let temp;
test('the officer creates a desk assistant with a one-time password', async () => {
  const r = await officer.post('/api/admin/officers', { username: 'desk.meera', role: 'assistant' });
  assert.equal(r.status, 201);
  temp = r.data.tempPassword;
  assert.match(temp, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  assert.equal(await sql("SELECT must_change_password FROM admin WHERE name='desk.meera'"), '1');
  assert.ok(!(await sql("SELECT password FROM admin WHERE name='desk.meera'")).includes(temp));
});

test('the one-time password must be changed before anything else', async () => {
  assistant = new Client();
  await assistant.post('/api/admin/login', { username: 'desk.meera', password: temp });
  const blocked = await assistant.get('/api/admin/voters');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.redirect, '/admin/account');
  const weak = await assistant.post('/api/admin/account/password', { current: temp, password: 'desk.meera99', confirm: 'desk.meera99' });
  assert.match(flashText(weak), /must not contain the username/);
  const ok = await assistant.post('/api/admin/account/password', { current: temp, password: 'green-kite-river-7', confirm: 'green-kite-river-7' });
  assert.equal(ok.status, 200);
  assert.equal((await assistant.get('/api/admin/voters')).status, 200);
});

test('a desk assistant can run the desk but not the election', async (t) => {
  await t.test('allowed: roll, one new code, cards, desk code', async () => {
    const add = await assistant.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman', name_local: 'అనిత రామన్' });
    assert.equal(add.status, 201);
    const id = await sql("SELECT id FROM voters WHERE voterid='V001'");
    assert.equal((await assistant.post(`/api/admin/voters/${id}/recode`, {})).status, 200);
    const cards = await assistant.get('/api/admin/cards');
    assert.equal(cards.data.voters[0].name_local, 'అనిత రామన్');
    assert.match((await assistant.get('/api/admin/desk')).data.code, /^DESK-/);
  });
  await t.test('refused: results, stage, clearing, candidates, removing voters, all codes, accounts', async () => {
    const id = await sql("SELECT id FROM voters WHERE voterid='V001'");
    const refused = [
      ['GET', '/api/results'], ['POST', '/api/admin/election/status'], ['POST', '/api/admin/election/reset'],
      ['GET', '/api/admin/candidates'], ['DELETE', `/api/admin/voters/${id}`], ['POST', '/api/admin/voters/recode-all'],
      ['GET', '/api/admin/officers'], ['POST', '/api/admin/desk/regenerate'],
    ];
    for (const [m, p] of refused) {
      const r = await assistant.raw(m, p, { json: m === 'GET' ? undefined : {} });
      assert.ok([403].includes(r.status), `${m} ${p} → ${r.status}`);
    }
    assert.equal(await sql("SELECT status FROM elections WHERE id = 1"), 'setup');
  });
  await t.test('the menu data says which role is signed in', async () => {
    assert.equal((await assistant.get('/api/meta')).data.adminRole, 'assistant');
  });
});

test('changing a password signs that account out everywhere else', async () => {
  const other = new Client();
  await other.post('/api/admin/login', { username: 'desk.meera', password: 'green-kite-river-7' });
  assert.equal((await other.get('/api/admin/voters')).status, 200);
  await assistant.post('/api/admin/account/password', { current: 'green-kite-river-7', password: 'orange-boat-cloud-3', confirm: 'orange-boat-cloud-3' });
  assert.equal((await other.get('/api/admin/voters')).status, 401);
  assert.equal((await assistant.get('/api/admin/voters')).status, 200);
});

test('switching an account off signs it out at once', async () => {
  const id = await sql("SELECT id FROM admin WHERE name='desk.meera'");
  await officer.post(`/api/admin/officers/${id}/active`, { active: '0' });
  assert.equal((await assistant.get('/api/admin/voters')).status, 401);
  const again = await new Client().post('/api/admin/login', { username: 'desk.meera', password: 'orange-boat-cloud-3' });
  assert.equal(again.status, 401);
  await officer.post(`/api/admin/officers/${id}/active`, { active: '1' });
});

test('there is always at least one returning officer', async () => {
  const me = await sql("SELECT id FROM admin WHERE name='officer'");
  assert.equal((await officer.post(`/api/admin/officers/${me}/active`, { active: '0' })).status, 409);
  assert.equal((await officer.post(`/api/admin/officers/${me}/role`, { role: 'assistant' })).status, 409);
});

test('an account locks after 10 wrong passwords, whichever browsers they come from', async () => {
  for (let i = 0; i < 10; i++) await new Client().post('/api/admin/login', { username: 'desk.meera', password: `wrong-${i}-password` });
  const r = await new Client().post('/api/admin/login', { username: 'desk.meera', password: 'orange-boat-cloud-3' });
  assert.equal(r.status, 429);
  assert.match(r.data.error, /account is locked/);
  const id = await sql("SELECT id FROM admin WHERE name='desk.meera'");
  const reset = await officer.post(`/api/admin/officers/${id}/reset-password`, {});
  const fresh = await new Client().post('/api/admin/login', { username: 'desk.meera', password: reset.data.tempPassword });
  assert.equal(fresh.status, 200); // a reset also unlocks
});

test('new access codes for everyone: officer only, confirmed, never while voting is open', async () => {
  await officer.post('/api/admin/voters', { voterid: 'V002', name: 'Bhaskar Nair' });
  const before = await sql("SELECT GROUP_CONCAT(qr_token ORDER BY id) FROM voters");
  assert.match(flashText(await officer.post('/api/admin/voters/recode-all', { confirm: 'yes' })), /Type NEW CODES/);
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  assert.equal((await officer.post('/api/admin/voters/recode-all', { confirm: 'NEW CODES' })).status, 409);
  await officer.post('/api/admin/election/status', { election_status: 'setup' });
  const ok = await officer.post('/api/admin/voters/recode-all', { confirm: 'new codes' });
  assert.equal(ok.data.count, 2);
  const after = await sql("SELECT GROUP_CONCAT(qr_token ORDER BY id) FROM voters");
  assert.notEqual(after, before);
  assert.equal(await sql('SELECT COUNT(DISTINCT qr_token) FROM voters'), '2');
});

test('an officer session ends after the configured number of hours', async () => {
  const config = require('../config');
  const c = new Client();
  await c.post('/api/admin/login', OFFICER);
  const sid = decodeURIComponent(c.cookies.get('VSSTOVS')).slice(2).split('.')[0];
  const row = await sql('SELECT data FROM sessions WHERE session_id = ?', [sid]);
  const data = JSON.parse(row);
  data.admin_since = Date.now() - (config.adminSessionHours * 3600 * 1000 + 1000);
  await sql('UPDATE sessions SET data = ? WHERE session_id = ?', [JSON.stringify(data), sid]);
  assert.equal((await c.get('/api/admin/dashboard')).status, 401);
});
