'use strict';
/**
 * Port of legacy-php/tests/concurrency.sh: one card signed in on six devices,
 * all pressing "cast" at the same instant. Exactly one ballot must land.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, Client, installAndLogin } = require('./helpers');

before(async () => {
  await start();
  const officer = await installAndLogin();
  await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' });
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
});
after(stop);

for (const devices of [6, 25]) {
  test(`one card, ${devices} devices, all casting at once`, async () => {
    await sql('DELETE FROM ballots');
    await sql('UPDATE candidates SET votes = 0');
    await sql('UPDATE voters SET isvoted = 0');
    const code = await sql("SELECT qr_token FROM voters WHERE voterid='V001'");
    const cand = Number(await sql('SELECT id FROM candidates LIMIT 1'));

    const phones = [];
    for (let i = 0; i < devices; i++) {
      const c = new Client();
      const r = await c.post('/api/vote/signin', { code });
      assert.equal(r.data.redirect, '/ballot', `device ${i} reached the ballot`);
      await c.refreshToken();
      phones.push(c);
    }

    const results = await Promise.all(phones.map((c) => c.post('/api/vote/cast', { candidate: cand })));
    const ok = results.filter((r) => r.data.redirect === '/vote-success').length;

    assert.equal(ok, 1, 'exactly one device told "vote recorded"');
    assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');
    assert.equal(await sql(`SELECT votes FROM candidates WHERE id=${cand}`), '1');
    assert.equal(await sql("SELECT isvoted FROM voters WHERE voterid='V001'"), '1');
    for (const r of results.filter((x) => x.data.redirect !== '/vote-success')) {
      assert.match(r.data.flash[0].message, /already been recorded/);
    }
  });
}
