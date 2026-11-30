'use strict';
/**
 * Hosted databases (TiDB Cloud, PlanetScale-style proxies, most clouds) close
 * idle connections. The app must notice and use a fresh one instead of
 * showing "MySQL is not answering" on the next page.
 */
const net = require('net');

/* A stand-in for a cloud database proxy: it forwards to MySQL, and when
   "poisoned" it silently drops every open connection — the client only
   finds out on its next write, which is answered with a TCP reset. */
const REAL_PORT = Number(process.env.TEST_DB_PORT || process.env.DB_PORT || 3306);
const PROXY_PORT = 33000 + (process.pid % 500);
const links = [];
const proxy = net.createServer((client) => {
  const upstream = net.connect(REAL_PORT, process.env.TEST_DB_HOST || '127.0.0.1');
  const link = { client, upstream, poisoned: false, index: links.length };
  links.push(link);
  client.on('data', (d) => {
    if (link.poisoned) { client.resetAndDestroy(); upstream.destroy(); return; }
    upstream.write(d);
  });
  upstream.on('data', (d) => { if (!link.poisoned) client.write(d); });
  const end = () => { client.destroy(); upstream.destroy(); };
  client.on('error', end); upstream.on('error', end); client.on('close', end); upstream.on('close', end);
});
proxy.listen(PROXY_PORT);
process.env.TEST_DB_PORT = String(PROXY_PORT);

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, installAndLogin } = require('./helpers');

let officer;
before(async () => { await start(); officer = await installAndLogin(); });
after(async () => { await stop(); proxy.close(); });

/** Drop every connection the app holds (link 0 is the test's own connection). */
async function killAppConnections() {
  let n = 0;
  for (const l of links) if (l.index > 0 && !l.poisoned && !l.client.destroyed) { l.poisoned = true; n += 1; }
  return n;
}

test('pages keep working after the database closes idle connections', async () => {
  assert.equal((await officer.get('/api/admin/dashboard')).status, 200);
  const killed = await killAppConnections();
  assert.ok(killed > 0, 'the app had pooled connections to close');
  await new Promise((r) => setTimeout(r, 200));
  for (let i = 0; i < 5; i++) {
    const r = await officer.get('/api/admin/dashboard');
    assert.equal(r.status, 200, `request ${i + 1} after the cut: ${JSON.stringify(r.data)}`);
  }
});

test('a vote transaction also survives a closed connection', async () => {
  await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' });
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  const { Client } = require('./helpers');
  const v = new Client();
  await v.post('/api/vote/signin', { code: await sql("SELECT qr_token FROM voters WHERE voterid='V001'") });
  await killAppConnections();
  await new Promise((r) => setTimeout(r, 200));
  const cast = await v.post('/api/vote/cast', { candidate: Number(await sql('SELECT id FROM candidates LIMIT 1')) });
  assert.equal(cast.data.redirect, '/vote-success', JSON.stringify(cast.data));
  assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1');
});
