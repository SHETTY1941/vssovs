'use strict';
/** PHOTO_STORAGE=database: photos survive hosts that wipe their disk (Render free plan). */
process.env.PHOTO_STORAGE = 'database';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { start, stop, sql, Client, installAndLogin } = require('./helpers');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let officer;
before(async () => { await start(); officer = await installAndLogin(); await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman' }); });
after(stop);

test('a photo is stored in MySQL, not on disk, and served from there', async () => {
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman' }, { photo: { data: PNG, type: 'image/png', name: 'a.png' } });
  const c = (await officer.get('/api/admin/candidates')).data.candidates[0];
  assert.equal(await sql('SELECT COUNT(*) FROM photos'), '1');
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, 0);
  const r = await new Client().raw('GET', c.photoUrl);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
});

test('replacing and removing a photo clean up the stored copy', async () => {
  const c = (await officer.get('/api/admin/candidates')).data.candidates[0];
  await officer.upload('PUT', `/api/admin/candidates/${c.id}`, { voterid: 'V001', name: 'Anita Raman' }, { photo: { data: PNG, type: 'image/png', name: 'b.png' } });
  assert.equal(await sql('SELECT COUNT(*) FROM photos'), '1');
  await officer.del(`/api/admin/candidates/${c.id}`);
  assert.equal(await sql('SELECT COUNT(*) FROM photos'), '0');
});
