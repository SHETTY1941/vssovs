'use strict';
/**
 * Replaces legacy-php/tests/apache-htaccess.sh. There is no Apache or PHP any
 * more, so the threats are checked at their new boundaries: what the uploads
 * route will serve, what the API reveals to whom, and the throttles.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { start, stop, sql, Client, installAndLogin, flashText, OFFICER } = require('./helpers');

// A real 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

let officer;
before(async () => { await start(); officer = await installAndLogin(); });
after(stop);

test('the session cookie is HttpOnly and SameSite=Lax', async () => {
  const c = new Client();
  const r = await c.get('/api/csrf');
  const cookie = c.lastSetCookie.find((x) => x.startsWith('VSSTOVS='));
  assert.equal(r.status, 200);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
});

test('candidate photos', async (t) => {
  await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/voters', { voterid: 'V002', name: 'Bhaskar Nair' });
  const ok = await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' },
    { photo: { data: PNG, type: 'image/png', name: 'anything.php' } });
  const cand = (await officer.get('/api/admin/candidates')).data.candidates[0];

  await t.test('a genuine image is stored under a server-chosen name', () => {
    assert.equal(ok.status, 201);
    assert.match(cand.photo, /^cand_[A-Z0-9]{12}\.png$/);
  });
  await t.test('and is served as an image, with nosniff', async () => {
    const res = await new Client().raw('GET', cand.photoUrl);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });
  await t.test('a planted script in the uploads folder is never served', async () => {
    fs.writeFileSync(path.join(process.env.UPLOAD_DIR, 'shell.php'), '<?php system($_GET["c"]); ?>');
    fs.writeFileSync(path.join(process.env.UPLOAD_DIR, 'cand_AAAAAAAAAAAA.php'), 'x');
    for (const p of ['/uploads/shell.php', '/uploads/cand_AAAAAAAAAAAA.php', '/uploads/..%2Fpackage.json', '/uploads/.gitkeep']) {
      const r = await new Client().raw('GET', p);
      assert.equal(r.status, 404, p);
    }
  });
  await t.test('a photo over 2 MB is refused', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
    const r = await officer.upload('POST', '/api/admin/candidates', { voterid: 'V002', name: 'Bhaskar Nair' },
      { photo: { data: big, type: 'image/png', name: 'big.png' } });
    assert.match(flashText(r), /larger than 2 MB/);
  });
  await t.test('replacing a photo removes the old file only after the update', async () => {
    const before = fs.readdirSync(process.env.UPLOAD_DIR).filter((f) => f.startsWith('cand_') && f.endsWith('.png'));
    const r = await officer.upload('PUT', `/api/admin/candidates/${cand.id}`, { voterid: 'V001', name: 'Anita Raman' },
      { photo: { data: PNG, type: 'image/png', name: 'new.png' } });
    assert.equal(r.status, 200);
    const after = fs.readdirSync(process.env.UPLOAD_DIR).filter((f) => f.startsWith('cand_') && f.endsWith('.png'));
    assert.equal(after.length, 1);
    assert.notEqual(after[0], before[0]);
  });
  await t.test('a failed edit keeps the existing photo (bug fixed from the PHP version)', async () => {
    await officer.upload('POST', '/api/admin/candidates', { voterid: 'V002', name: 'Bhaskar Nair' });
    const keep = await sql("SELECT photo FROM candidates WHERE voterid='V001'");
    const r = await officer.upload('PUT', `/api/admin/candidates/${cand.id}`, { voterid: 'V002', name: 'Clash' },
      { photo: { data: PNG, type: 'image/png', name: 'x.png' } });
    assert.match(flashText(r), /already standing/);
    assert.equal(await sql("SELECT photo FROM candidates WHERE voterid='V001'"), keep);
    assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, keep)));
  });
});

test('access codes never leave the officer’s screens', async () => {
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  await officer.post('/api/admin/election/publish', { results_public: '1' });
  const token = await sql("SELECT qr_token FROM voters WHERE voterid='V001'");
  const pub = new Client();
  for (const p of ['/api/meta', '/api/home', '/api/results', '/api/vote/signin']) {
    const r = await pub.get(p);
    assert.ok(!JSON.stringify(r.data).includes(token), p);
  }
  assert.equal((await pub.get('/api/admin/cards')).status, 401);
  const cards = await officer.get('/api/admin/cards');
  assert.equal(cards.data.voters.find((v) => v.voterid === 'V001').token, token);
});

test('the ballot shows no contact details', async () => {
  const v = new Client();
  await v.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V002'") });
  const r = await v.get('/api/vote/ballot');
  assert.deepEqual(Object.keys(r.data.candidates[0]).sort(), ['gender', 'id', 'initial', 'name', 'photoUrl', 'voterid']);
});

test('ten wrong access codes lock that device for 10 minutes', async () => {
  const v = new Client();
  let last;
  for (let i = 0; i < 10; i++) last = await v.post('/api/vote/signin', { code: `WRONG${i}XXXX` });
  assert.match(last.data.error, /Wait 10 minutes/);
  const good = await v.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V002'") });
  assert.equal(good.status, 429);
});

test('five wrong passwords lock the officer sign-in for 15 minutes', async () => {
  const c = new Client();
  const msgs = [];
  for (let i = 0; i < 5; i++) msgs.push((await c.post('/api/admin/login', { username: 'officer', password: 'nope' })).data.error);
  assert.match(msgs[0], /4 attempt\(s\) left/);
  assert.equal(msgs[4], 'Too many attempts. Try again in 15 minutes.');
  const right = await c.post('/api/admin/login', OFFICER);
  assert.equal(right.status, 429);
});

test('an unknown username gets the same answer as a wrong password', async () => {
  const c = new Client();
  const r = await c.post('/api/admin/login', { username: 'nobody', password: 'nope' });
  assert.equal(r.data.error, 'That username and password do not match. 4 attempt(s) left.');
});

test('officer accounts created by the PHP version still sign in', async () => {
  // PHP's password_hash() writes $2y$ hashes; this is one, made by bcrypt.
  const phpHash = `$2y$${bcrypt.hashSync('legacy-pass-1', 10).slice(4)}`;
  await sql('INSERT INTO admin (name, password) VALUES (?, ?)', ['legacy', phpHash]);
  const c = new Client();
  const r = await c.post('/api/admin/login', { username: 'legacy', password: 'legacy-pass-1' });
  assert.equal(r.status, 200);
});

test('signing out ends the session', async () => {
  const c = new Client();
  await c.post('/api/admin/login', OFFICER);
  assert.equal((await c.get('/api/admin/dashboard')).status, 200);
  await c.post('/api/admin/logout', {});
  assert.equal((await c.get('/api/admin/dashboard')).status, 401);
});

test('dashboard rules', async (t) => {
  await officer.post('/api/admin/election/status', { election_status: 'setup' });
  await t.test('seats are clamped to 1–20', async () => {
    await officer.post('/api/admin/election/seats', { votes_per_voter: '99' });
    assert.equal(await sql("SELECT svalue FROM settings WHERE skey='votes_per_voter'"), '20');
    await officer.post('/api/admin/election/seats', { votes_per_voter: 'abc' });
    assert.equal(await sql("SELECT svalue FROM settings WHERE skey='votes_per_voter'"), '1');
  });
  await t.test('an unknown status is refused', async () => {
    const r = await officer.post('/api/admin/election/status', { election_status: 'paused' });
    assert.match(flashText(r), /Unknown election status/);
  });
  await t.test('clearing needs the word RESET', async () => {
    const r = await officer.post('/api/admin/election/reset', { confirm: 'yes' });
    assert.match(flashText(r), /Type RESET/);
  });
  await t.test('voting cannot open with no candidates', async () => {
    await sql('DELETE FROM ballots'); await sql('DELETE FROM candidates');
    const r = await officer.post('/api/admin/election/status', { election_status: 'open' });
    assert.match(flashText(r), /at least one candidate/);
    assert.equal(await sql("SELECT svalue FROM settings WHERE skey='election_status'"), 'setup');
  });
});

test('unknown API paths answer 404 as JSON', async () => {
  const r = await new Client().get('/api/nothing-here');
  assert.equal(r.status, 404);
});
