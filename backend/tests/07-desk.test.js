'use strict';
/** Voting desks: only an unlocked device can take votes. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, Client, installAndLogin, flashText } = require('./helpers');

let officer; let deskCode; let voterCode; let candId;
before(async () => {
  await start();
  officer = await installAndLogin({ requireDesk: true });
  await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/voters', { voterid: 'V002', name: 'Bhaskar Nair' });
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  deskCode = (await officer.get('/api/admin/desk')).data.code;
  voterCode = await sql("SELECT qr_token FROM voters WHERE voterid='V002'");
  candId = Number(await sql('SELECT id FROM candidates LIMIT 1'));
});
after(stop);

test('the officer has a desk code', () => assert.match(deskCode, /^DESK-[2-9A-HJ-NP-Z]{8}$/));

test('a phone that only knows the address cannot vote', async () => {
  const phone = new Client();
  const s = await phone.get('/api/vote/signin');
  assert.equal(s.data.desk, false);
  assert.equal(s.data.deskRequired, true);
  const r = await phone.post('/api/vote/signin', { code: voterCode });
  assert.equal(r.status, 403);
  assert.match(flashText(r), /official voting desk/);
  assert.equal((await phone.get('/api/vote/ballot')).status, 401); // not even signed in
  assert.equal(await sql("SELECT isvoted FROM voters WHERE voterid='V002'"), '0');
});

test('a wrong desk code is refused, and guessing is throttled', async () => {
  const c = new Client();
  const r = await c.post('/api/desk/unlock', { code: 'DESK-WRONG123' });
  assert.equal(r.status, 401);
  let last;
  for (let i = 0; i < 9; i++) last = await c.post('/api/desk/unlock', { code: `NOPE${i}` });
  assert.equal(last.status, 429);
  assert.equal((await c.post('/api/desk/unlock', { code: deskCode })).status, 429);
});

test('an unlocked desk takes a vote; the desk code is case- and dash-insensitive', async () => {
  const desk = new Client();
  const u = await desk.post('/api/desk/unlock', { code: deskCode.toLowerCase().replace('-', ' ') });
  assert.equal(u.status, 200);
  assert.equal((await desk.get('/api/meta')).data.desk, true);
  await desk.post('/api/vote/signin', { code: voterCode });
  const cast = await desk.post('/api/vote/cast', { candidate: candId });
  assert.equal(cast.data.redirect, '/vote-success');
  assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');

  // showing the desk code at sign-in turns the device back into a normal one
  const end = await desk.post('/api/vote/signin', { code: deskCode });
  assert.equal(end.data.deskEnded, true);
  assert.equal((await desk.get('/api/meta')).data.desk, false);
});

test('unlocking a desk signs the officer out of that device', async () => {
  const c = new Client();
  await c.post('/api/admin/login', { username: 'officer', password: 'election2026' });
  assert.equal((await c.get('/api/admin/dashboard')).status, 200);
  await c.post('/api/desk/unlock', { code: deskCode });
  assert.equal((await c.get('/api/admin/dashboard')).status, 401);
});

test('a new desk code locks every desk at once', async () => {
  const desk = new Client();
  await desk.post('/api/desk/unlock', { code: deskCode });
  assert.equal((await desk.get('/api/desk')).data.desk, true);
  const fresh = (await officer.post('/api/admin/desk/regenerate', {})).data.code;
  assert.notEqual(fresh, deskCode);
  assert.equal((await desk.get('/api/desk')).data.desk, false);
  const r = await desk.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V001'") });
  assert.equal(r.status, 403);
  assert.equal((await officer.get('/api/admin/desk')).data.code, fresh);
});

test('the desk requirement can be switched off for testing', async () => {
  await officer.post('/api/admin/desk/required', { required: '0' });
  const phone = new Client();
  const r = await phone.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V001'") });
  assert.equal(r.data.redirect, '/ballot');
});

test('only the officer can see or change the desk code', async () => {
  const s = new Client();
  assert.equal((await s.get('/api/admin/desk')).status, 401);
  assert.equal((await s.post('/api/admin/desk/regenerate', {})).status, 401);
  for (const p of ['/api/meta', '/api/home', '/api/vote/signin', '/api/desk']) {
    const r = await s.get(p);
    assert.ok(!JSON.stringify(r.data).includes('DESK-'), p);
  }
});

test('the officer button ends the desk with the desk code, even mid-ballot', async () => {
  await officer.post('/api/admin/desk/required', { required: '1' });
  const code = (await officer.get('/api/admin/desk')).data.code;
  const desk = new Client();
  await desk.post('/api/desk/unlock', { code });
  await desk.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V001'") });
  assert.equal((await desk.post('/api/desk/end', { code: 'DESK-WRONG000' })).status, 401);
  assert.equal((await desk.get('/api/desk')).data.desk, true);
  const r = await desk.post('/api/desk/end', { code });
  assert.equal(r.data.deskEnded, true);
  assert.equal(r.data.redirect, '/');
  assert.equal((await desk.get('/api/desk')).data.desk, false);
  assert.equal((await desk.get('/api/vote/ballot')).status, 401); // the half-way voter is signed out
  assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1'); // nothing new recorded
});
