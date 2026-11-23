'use strict';
/** Port of legacy-php/tests/csv-import.sh: a file as Excel actually saves it. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, sql, installAndLogin, flashText } = require('./helpers');

let officer;
before(async () => { await start(); officer = await installAndLogin(); });
after(stop);

const excel = Buffer.concat([
  Buffer.from([0xef, 0xbb, 0xbf]),
  Buffer.from(
    'voterid,name,gender,email,phone\r\n'
    + 'EX-001,"Smith, Jonathan",Male,j@x.test,9000000001\r\n'
    + 'EX-002,  Padma Iyer  ,Female,p@x.test,9000000002\r\n'
    + '\r\n'
    + 'EX-003,Tomás Ibáñez,Male,t@x.test,9000000003\r\n'
    + 'EX-001,Duplicate Person,Male,d@x.test,9000000004\r\n'
    + 'EX-004,No Gender Given,,n@x.test,9000000005\r\n',
    'utf8'
  ),
]);

test('an Excel-saved CSV', async (t) => {
  const r = await officer.upload('POST', '/api/admin/voters/import', {}, { csv: { data: excel, type: 'text/csv', name: 'excel.csv' } });
  await t.test('4 unique rows imported', async () => assert.equal(await sql('SELECT COUNT(*) FROM voters'), '4'));
  await t.test('BOM stripped from the first ID', async () => assert.equal(await sql("SELECT voterid FROM voters WHERE voterid LIKE '%EX-001'"), 'EX-001'));
  await t.test('quoted comma kept in the name', async () => assert.equal(await sql("SELECT name FROM voters WHERE voterid='EX-001'"), 'Smith, Jonathan'));
  await t.test('surrounding spaces trimmed', async () => assert.equal(await sql("SELECT name FROM voters WHERE voterid='EX-002'"), 'Padma Iyer'));
  await t.test('accents survive (utf-8 hex)', async () => assert.equal(await sql("SELECT HEX(name) FROM voters WHERE voterid='EX-003'"), '546F6DC3A173204962C3A1C3B1657A'));
  await t.test('duplicate row skipped', async () => assert.equal(await sql("SELECT COUNT(*) FROM voters WHERE voterid='EX-001'"), '1'));
  await t.test('missing gender defaults', async () => assert.equal(await sql("SELECT gender FROM voters WHERE voterid='EX-004'"), 'Other'));
  await t.test('every import got an access code', async () => assert.equal(await sql('SELECT COUNT(DISTINCT qr_token) FROM voters'), '4'));
  await t.test('the officer is told a row was skipped', () => assert.match(flashText(r), /Imported 4 voter\(s\)\. Skipped 1 row/));
});

test('a file that is not a roll at all', async (t) => {
  await officer.upload('POST', '/api/admin/voters/import', {}, { csv: { data: 'this is not a csv\njust some prose\n', type: 'text/csv', name: 'junk.csv' } });
  await t.test('junk file adds nobody', async () => assert.equal(await sql('SELECT COUNT(*) FROM voters'), '4'));
  await t.test('no header row became a voter', async () => assert.equal(await sql("SELECT COUNT(*) FROM voters WHERE voterid LIKE '%voterid%'"), '0'));
});

test('no file chosen', async () => {
  const r = await officer.upload('POST', '/api/admin/voters/import', {});
  assert.match(flashText(r), /Choose a CSV file/);
});
