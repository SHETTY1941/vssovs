'use strict';
/**
 * Port of legacy-php/tests/end-to-end.sh: a whole election over HTTP against
 * real MySQL. Same steps, same 43 checks, against the REST API.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { start, stop, sql, Client, flashText, OFFICER } = require('./helpers');

let officer;
before(start);
after(stop);

test('SETUP', async (t) => {
  officer = new Client();
  const s0 = await officer.get('/api/setup');
  assert.equal(s0.data.adminExists, false);
  const s = await officer.post('/api/setup', { ...OFFICER, confirm: OFFICER.password });
  await t.test('setup creates the tables', () => assert.ok(s.data.done.includes('Tables created.')));
  const s2 = await officer.get('/api/setup');
  await t.test('setup locks itself afterwards', async () => {
    assert.equal(s2.data.adminExists, true);
    const again = await officer.post('/api/setup', { username: 'intruder', password: 'whatever123', confirm: 'whatever123' });
    assert.equal(again.status, 409);
    assert.equal(await sql('SELECT COUNT(*) FROM admin'), '1');
  });
});

test('ACCESS CONTROL (not signed in)', async (t) => {
  const stranger = new Client();
  for (const p of ['/api/admin/dashboard', '/api/admin/voters', '/api/admin/candidates', '/api/admin/cards']) {
    await t.test(`${p} sends a stranger to sign-in`, async () => {
      const r = await stranger.get(p);
      assert.equal(r.status, 401);
      assert.equal(r.data.redirect, '/admin/login');
    });
  }
});

test('ADMIN SIGN-IN', async (t) => {
  const wrong = await officer.post('/api/admin/login', { username: 'officer', password: 'WRONGPASS' });
  await t.test('a wrong password is counted and refused', () => {
    assert.equal(wrong.status, 401);
    assert.match(wrong.data.error, /attempt\(s\) left/);
  });
  const ok = await officer.post('/api/admin/login', OFFICER);
  const dash = await officer.get('/api/admin/dashboard');
  await t.test('the right password signs the officer in', () => {
    assert.equal(ok.status, 200);
    assert.equal(dash.status, 200);
    assert.equal(dash.data.adminName, 'officer');
  });
});

test('CSRF', async (t) => {
  await t.test('a POST with no CSRF token is rejected', async () => {
    const r = await officer.raw('POST', '/api/admin/voters', { json: { voterid: 'X9', name: 'Forged' }, csrf: false });
    assert.equal(r.status, 419);
  });
});

test('VOTERS', async (t) => {
  // Desks are covered by 07-desk; this suite replays the PHP behaviour.
  await officer.post('/api/admin/desk/required', { required: '0' });
  await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Anita Raman', gender: 'Female', email: 'a@x.com', phone: '900001' });
  await officer.post('/api/admin/voters', { voterid: 'V002', name: 'Bhaskar Nair', gender: 'Male', email: 'b@x.com', phone: '900002' });
  await officer.post('/api/admin/voters', { voterid: 'V003', name: 'Chitra Menon', gender: 'Female' });
  const dup = await officer.post('/api/admin/voters', { voterid: 'V001', name: 'Duplicate' });
  const list = await officer.get('/api/admin/voters');
  await t.test('three voters are on the roll', () => assert.equal(list.data.total, 3));
  await t.test('a duplicate voter ID is refused', () => assert.match(flashText(dup), /already on the roll/));

  await officer.post('/api/admin/voters', { voterid: "V9' OR '1'='1", name: 'Injection Test' });
  await t.test('a quote in the voter ID is stored, not executed', async () => {
    assert.equal(await sql('SELECT COUNT(*) FROM voters'), '4');
    assert.equal(await sql("SELECT name FROM voters WHERE voterid = ?", ["V9' OR '1'='1"]), 'Injection Test');
  });
  await t.test('the quote comes back as data (React escapes it on the page)', async () => {
    const r = await officer.get('/api/admin/voters?q=Injection');
    assert.equal(r.headers.get('content-type').startsWith('application/json'), true);
    assert.equal(r.data.voters[0].voterid, "V9' OR '1'='1");
  });

  const csv = 'voterid,name,gender,email,phone\nV010,Deepa Iyer,Female,d@x.com,900010\nV011,Ravi Shankar,Male,r@x.com,900011\nV010,Dupe,Male,,\n';
  const imp = await officer.upload('POST', '/api/admin/voters/import', {}, { csv: { data: csv, type: 'text/csv', name: 'imp.csv' } });
  await t.test('CSV import adds 2 and skips the duplicate', () => assert.match(flashText(imp), /Imported 2 voter/));
  await t.test('every voter has a unique access code', async () => {
    assert.equal(await sql('SELECT COUNT(DISTINCT qr_token) FROM voters'), await sql('SELECT COUNT(*) FROM voters'));
  });
});

test('CANDIDATES', async (t) => {
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V001', name: 'Anita Raman', gender: 'Female' });
  await officer.upload('POST', '/api/admin/candidates', { voterid: 'V002', name: 'Bhaskar Nair', gender: 'Male' });
  const ghost = await officer.upload('POST', '/api/admin/candidates', { voterid: 'NOPE', name: 'Ghost' });
  await t.test('a candidate not on the roll is refused', () => assert.match(flashText(ghost), /is on the roll/));
  const list = await officer.get('/api/admin/candidates');
  await t.test('two candidates are standing', () => assert.equal(list.data.candidates.length, 2));

  const shell = await officer.upload('POST', '/api/admin/candidates',
    { voterid: 'V003', name: 'Chitra Menon' },
    { photo: { data: '<?php echo "pwned"; ?>', type: 'image/jpeg', name: 'shell.php' } });
  await t.test('a PHP file disguised as a photo is rejected', () => assert.match(flashText(shell), /JPG, PNG or WebP/));
  await t.test('no php file reached the uploads folder', () => {
    const files = fs.readdirSync(process.env.UPLOAD_DIR);
    assert.equal(files.filter((f) => f.endsWith('.php')).length, 0);
    assert.equal(files.length, 0);
  });
});

let voter;
test('OPENING THE BALLOT', async (t) => {
  voter = new Client();
  const before = await voter.get('/api/vote/signin');
  await t.test('voters cannot sign in before the ballot opens', async () => {
    assert.equal(before.data.status, 'setup');
    const r = await voter.post('/api/vote/signin', { code: 'ANYTHING12' });
    assert.equal(r.status, 409);
  });
  await officer.post('/api/admin/election/status', { election_status: 'open' });
  const meta = await officer.get('/api/meta');
  await t.test('the officer opens the ballot', () => assert.equal(meta.data.statusLabel, 'Voting open'));
});

test('VOTING', async (t) => {
  const CODE1 = await sql("SELECT qr_token FROM voters WHERE voterid='V001'");
  const CAND1 = await sql("SELECT id FROM candidates WHERE voterid='V001'");
  const CAND2 = await sql("SELECT id FROM candidates WHERE voterid='V002'");

  const bad = await voter.post('/api/vote/signin', { code: 'BADCODEXX' });
  await t.test('a wrong access code is refused', () => assert.match(bad.data.error, /not on the roll/));

  const ok = await voter.post('/api/vote/signin', { code: CODE1.toLowerCase() });
  const paper = await voter.get('/api/vote/ballot');
  await t.test('a valid code opens the ballot paper', () => {
    assert.equal(ok.data.redirect, '/ballot');
    assert.equal(paper.status, 200);
    assert.equal(paper.data.voter.voterid, 'V001');
  });
  await t.test('the ballot lists the candidates', () => {
    assert.deepEqual(paper.data.candidates.map((c) => c.name), ['Anita Raman', 'Bhaskar Nair']);
  });

  const cast = await voter.post('/api/vote/cast', { candidate: CAND1 });
  const receipt = await voter.get('/api/vote/receipt');
  await t.test('the vote is recorded', () => {
    assert.equal(cast.data.redirect, '/vote-success');
    assert.deepEqual(receipt.data.receipt, { recorded: true }); // no name, no choices, no count
  });
  await t.test('the receipt is shown only once', async () => {
    const again = await voter.get('/api/vote/receipt');
    assert.equal(again.data.redirect, '/');
  });
  await t.test('the candidate total went up by one', async () => assert.equal(await sql(`SELECT votes FROM candidates WHERE id=${CAND1}`), '1'));
  await t.test('one ballot is in the box', async () => assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1'));
  await t.test('the voter is marked on the register', async () => assert.equal(await sql("SELECT isvoted FROM voters WHERE voterid='V001'"), '1'));

  await t.test('the ballot row holds no voter reference', async () => {
    const [cols] = await Promise.all([sql("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION SEPARATOR ' ') FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'ballots'")]);
    assert.equal(cols, 'id candidate_id cast_at election_id'); // still no voter reference
  });

  await t.test('after voting the device returns to sign-in', async () => {
    const r = await voter.get('/api/vote/ballot');
    assert.equal(r.status, 401);
    assert.equal(r.data.redirect, '/vote');
  });
  const fresh = new Client();
  const twice = await fresh.post('/api/vote/signin', { code: CODE1 });
  await t.test('the same card cannot vote twice', () => assert.match(twice.data.error, /already been recorded/));
  await t.test('still only one ballot in the box', async () => assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '1'));

  const CODE2 = await sql("SELECT qr_token FROM voters WHERE voterid='V002'");
  const second = new Client();
  await second.post('/api/vote/signin', { code: CODE2 });
  const cast2 = await second.post('/api/vote/cast', { candidate: [CAND2] });
  await t.test('a second voter can vote', () => assert.equal(cast2.data.redirect, '/vote-success'));
});

test('NO COUNTS ON VOTER-FACING SCREENS', async (t) => {
  const pub = new Client();
  for (const p of ['/api/home', '/api/vote/signin']) {
    await t.test(`${p} shows no tallies`, async () => {
      const r = await pub.get(p);
      for (const k of ['totalVoters', 'votedCount', 'turnout', 'votes']) assert.equal(k in r.data, false, k);
    });
  }
});

test('RESULTS', async (t) => {
  const pub = new Client();
  const hidden = await pub.get('/api/results');
  await t.test('results are hidden from the public by default', () => {
    assert.equal(hidden.status, 403);
    assert.equal(hidden.data.redirect, '/admin/login');
  });
  const r = await officer.get('/api/results');
  await t.test('the officer can see the count', () => assert.equal(r.data.votedCount, 2));
  await t.test('a tie is reported', () => assert.equal(r.data.tiedAtTop, 2));

  await officer.post('/api/admin/election/publish', { results_public: '1' });
  const open = await pub.get('/api/results');
  await t.test('published results are readable by anyone', () => assert.equal(open.status, 200));
  await t.test('phone numbers stay hidden from the public', () => assert.ok(!JSON.stringify(open.data).includes('900001')));
});

test('CLOSING AND CLEARING', async (t) => {
  await officer.post('/api/admin/election/status', { election_status: 'closed' });
  const meta = await officer.get('/api/meta');
  await t.test('the officer closes the ballot', () => assert.equal(meta.data.statusLabel, 'Voting closed'));
  const late = new Client();
  const s = await late.get('/api/vote/signin');
  await t.test('no one can vote after closing', () => assert.equal(s.data.status, 'closed'));

  const reset = await officer.post('/api/admin/election/reset', { confirm: 'reset' });
  await t.test('the count can be cleared for a rerun', () => assert.match(flashText(reset), /count is cleared/));
  await t.test('the ballot box is empty again', async () => assert.equal(await sql('SELECT COUNT(*) FROM ballots'), '0'));
  await t.test('every voter may vote again', async () => assert.equal(await sql('SELECT SUM(isvoted) FROM voters'), '0'));
});
