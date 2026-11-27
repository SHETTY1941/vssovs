'use strict';
/** Candidate CSV import: same columns as the roll, same rules as adding one by hand. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, installAndLogin, flashText } = require('./helpers');

let officer;
before(async () => {
  await start();
  officer = await installAndLogin();
  for (const [id, name] of [['V001', 'Anita Raman'], ['V002', 'Bhaskar Nair'], ['V003', 'Chitra Menon'], ['V004', 'Deepa Iyer']]) {
    await officer.post('/api/admin/voters', { voterid: id, name });
  }
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V004', name: 'Deepa Iyer' });
});
after(stop);

const csv = '\uFEFFvoterid,name,gender,email,phone\r\n'
  + 'V001,"Raman, Anita",Female,anita@x.test,9000000001\r\n'
  + 'V002,Bhaskar Nair,male,,\r\n'
  + '\r\n'
  + 'V999,Not On Roll,Male,,\r\n'
  + 'V004,Deepa Again,Female,,\r\n'
  + 'V003,Chitra Menon,Female,not-an-email,\r\n'
  + ',No Voter Id,Male,,\r\n';

test('import applies the single-candidate rules', async (t) => {
  const r = await officer.upload('POST', '/api/admin/candidates/import', {}, { csv: { data: csv, type: 'text/csv', name: 'c.csv' } });
  await t.test('two valid rows imported', async () => assert.equal(await sql('SELECT COUNT(*) FROM candidates'), '3'));
  await t.test('the officer is told what was skipped and why', () => {
    assert.equal(flashText(r), 'Imported 2 candidate(s). Skipped: 1 not on the electoral roll, 1 already standing, 2 blank or invalid.');
  });
  await t.test('quoted commas and gender case handled', async () => {
    assert.equal(await sql("SELECT name FROM candidates WHERE voterid='V001'"), 'Raman, Anita');
    assert.equal(await sql("SELECT gender FROM candidates WHERE voterid='V002'"), 'Male');
  });
  await t.test('the existing candidate was not overwritten', async () => assert.equal(await sql("SELECT name FROM candidates WHERE voterid='V004'"), 'Deepa Iyer'));
  await t.test('imported candidates start with no photo and no votes', async () => {
    assert.equal(await sql("SELECT COUNT(*) FROM candidates WHERE photo IS NULL AND votes = 0 AND voterid IN ('V001','V002')"), '2');
  });
});

test('the import is refused once voting has opened', async () => {
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  const r = await officer.upload('POST', '/api/admin/candidates/import', {}, { csv: { data: 'V003,Chitra Menon\n', type: 'text/csv', name: 'c.csv' } });
  assert.equal(r.status, 409);
  assert.match(flashText(r), /locked/);
});

test('no file chosen', async () => {
  await officer.post('/api/admin/election/status', { election_status: 'setup' });
  const r = await officer.upload('POST', '/api/admin/candidates/import', {});
  assert.match(flashText(r), /Choose a CSV file/);
});
