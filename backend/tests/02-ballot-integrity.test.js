'use strict';
/**
 * Port of legacy-php/tests/ballot-integrity.sh: the server enforces the
 * ballot rules even when the client is bypassed entirely.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, Client, installAndLogin, flashText } = require('./helpers');

let officer; let A; let B; let C;
before(async () => {
  await start();
  officer = await installAndLogin();
  for (const [id, name] of [['V001', 'Anita Raman'], ['V002', 'Bhaskar Nair'], ['V003', 'Chitra Menon'], ['V020', 'Third Person']]) {
    await officer.post('/api/admin/voters', { voterid: id, name });
  }
  for (const [id, name] of [['V001', 'Anita Raman'], ['V002', 'Bhaskar Nair'], ['V020', 'Third Candidate']]) {
    await officer.upload('POST', '/api/admin/candidates', { voterid: id, name });
  }
  [A, B, C] = (await sql('SELECT GROUP_CONCAT(id ORDER BY id) FROM candidates')).split(',').map(Number);
  await officer.post('/api/admin/election/seats', { votes_per_voter: 2 });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
});
after(stop);

async function signIn(voterid) {
  const c = new Client();
  await c.post('/api/vote/signin', { code: await sql('SELECT qr_token FROM voters WHERE voterid = ?', [voterid]) });
  return c;
}

test('three candidates standing', async () => assert.equal(await sql('SELECT COUNT(*) FROM candidates'), '3'));

test('over-voting (3 marks where 2 are allowed)', async (t) => {
  const v = await signIn('V001');
  const r = await v.post('/api/vote/cast', { candidate: [A, B, C] });
  await t.test('no ballots recorded', async () => assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '0'));
  await t.test('voter NOT marked as voted', async () => assert.equal(await sql("SELECT isvoted FROM voters WHERE voterid='V001'"), '0'));
  await t.test('voter is told why it was refused', () => assert.match(flashText(r), /more candidates than you may choose/));

  const stuffed = await v.post('/api/vote/cast', { candidate: [A, A, A] });
  await t.test('stuffing: duplicates collapse to one ballot', async () => {
    assert.equal(stuffed.data.redirect, '/vote-success');
    assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');
  });
  await t.test('stuffing: that candidate gained exactly one', async () => assert.equal(await sql(`SELECT votes FROM candidates WHERE id=${A}`), '1'));
});

test('a candidate that does not exist', async (t) => {
  const v = await signIn('V002');
  const r = await v.post('/api/vote/cast', { candidate: [999999] });
  await t.test('phantom candidate adds no ballot', async () => assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1'));
  await t.test('and the voter is told', () => assert.match(flashText(r), /no longer standing/));
});

test('blank and junk ballots', async (t) => {
  const v = await signIn('V003');
  const blank = await v.post('/api/vote/cast', {});
  const junk = await v.post('/api/vote/cast', { candidate: ['abc', -4, 0, null] });
  await t.test('empty ballot is not counted', async () => {
    assert.match(flashText(blank), /No candidate was marked/);
    assert.match(flashText(junk), /No candidate was marked/);
    assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');
  });
  await t.test('that voter may still vote', async () => assert.equal(await sql("SELECT isvoted FROM voters WHERE voterid='V003'"), '0'));
});

test('totals agree', async () => {
  assert.equal(await sql('SELECT IFNULL(SUM(votes),0) FROM candidates'), await sql('SELECT COUNT(*) FROM ballots'));
});

test('the ballot paper is locked while voting is open', async () => {
  const r = await officer.upload('POST', '/api/admin/candidates', { voterid: 'V003', name: 'Late Entry' });
  assert.equal(r.status, 409);
  const d = await officer.del(`/api/admin/candidates/${C}`);
  assert.equal(d.status, 409);
  assert.equal(await sql('SELECT COUNT(*) FROM candidates'), '3');
});

test('a voter who has voted cannot be removed from the roll', async () => {
  const id = await sql("SELECT id FROM voters WHERE voterid='V001'");
  const r = await officer.del(`/api/admin/voters/${id}`);
  assert.match(flashText(r), /already voted and cannot be removed/);
  assert.equal(await sql("SELECT COUNT(*) FROM voters WHERE voterid='V001'"), '1');
});
