/**
 * Drives a whole election through the React UI in a real browser, against a
 * running stack (docker compose up, or nginx + API locally).
 *
 *   npm i -D playwright && npx playwright install chromium
 *   BASE_URL=http://localhost:8080 node e2e/ui-walkthrough.mjs
 *
 * Expects a FRESH database (the first screen must be "Not set up yet").
 * Writes screenshots to ./e2e/screenshots (or SHOTS_DIR).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE_URL || 'http://localhost:8080';
const SHOTS = process.env.SHOTS_DIR || path.join(here, 'screenshots');
const FIX = process.env.FIXTURES_DIR || path.join(here, 'fixtures');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0; let fail = 0;
const problems = [];
function check(name, ok, detail = '') {
  if (ok) { pass += 1; console.log(`  PASS  ${name}`); } else { fail += 1; console.log(`  FAIL  ${name} ${detail}`); }
}

const browser = await chromium.launch();

async function newPage(label) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${label}] console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const text = (page) => page.locator('body').innerText();
/** Wait (up to 10 s) until the page shows `needle`; data reloads after a message appears. */
async function shows(page, needle) {
  try { await page.getByText(needle).first().waitFor({ timeout: 10000 }); return true; } catch { return false; }
}

async function download(page, button) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  const file = path.join(SHOTS, dl.suggestedFilename());
  await dl.saveAs(file);
  const head = fs.readFileSync(file).subarray(0, 5).toString();
  return { name: dl.suggestedFilename(), isPdf: head === '%PDF-', size: fs.statSync(file).size };
}

let current = null;
const onFatal = async (e) => {
  console.log(`  FAIL  ${e.message.split('\n')[0]}`);
  if (current) {
    console.log('  notices on screen:', await current.locator('.notice').allInnerTexts().catch(() => []));
    await current.screenshot({ path: path.join(SHOTS, 'failure.png'), fullPage: true }).catch(() => {});
  }
  console.log(problems.join('\n'));
  process.exit(1);
};
process.on('unhandledRejection', onFatal);
process.on('uncaughtException', onFatal);

/* ------------------------------------------------------------ install */
console.log('── INSTALL');
const officer = await newPage('officer');
current = officer;
await officer.goto(BASE);
await officer.getByText('Not set up yet').waitFor();
check('a fresh system says it is not set up', true);
await shot(officer, '01-not-set-up');
await officer.getByRole('link', { name: 'Run the installer' }).click();
await officer.getByLabel('Administrator username').fill('officer');
await officer.getByLabel('Password', { exact: true }).fill('election2026');
await officer.getByLabel('Repeat the password').fill('election2026');
await officer.getByRole('button', { name: 'Create the database and admin' }).click();
await officer.getByText('Setup is finished').waitFor();
check('the installer creates the officer and locks itself', (await text(officer)).includes('Administrator "officer" created.'));
await shot(officer, '02-setup-done');

/* ------------------------------------------------------------ sign in */
console.log('── OFFICER SIGN-IN');
await officer.getByRole('link', { name: 'Go to admin sign-in' }).click();
await officer.getByLabel('Username').fill('officer');
await officer.getByLabel('Password').fill('wrong-password');
await officer.getByRole('button', { name: 'Sign in' }).click();
await officer.getByText('attempt(s) left').waitFor();
check('a wrong password is refused with attempts left', true);
await officer.getByLabel('Password').fill('election2026');
await officer.getByRole('button', { name: 'Sign in' }).click();
await officer.getByRole('heading', { name: 'Dashboard' }).waitFor();
check('the officer reaches the dashboard', await shows(officer, 'Signed in as officer'));
await shot(officer, '03-dashboard-empty');

/* ------------------------------------------------------------ voters */
console.log('── VOTERS');
await officer.getByRole('link', { name: 'Voters', exact: true }).click();
await officer.getByRole('heading', { name: 'Electoral roll' }).waitFor();
await officer.getByLabel('Voter ID').fill('V100');
await officer.getByLabel('Full name').fill('Meera Krishnan');
await officer.getByLabel('Gender').selectOption('Female');
await officer.getByLabel(/Email/).fill('meera@example.com');
await officer.getByLabel(/Name in Telugu/).fill('మీరా కృష్ణన్');
await officer.getByRole('button', { name: 'Add voter' }).click();
await officer.getByText('Voter added. Access code:').waitFor();
check('a voter is added and their access code shown', true);

check('the Telugu name is saved and shown on the roll', await shows(officer, 'మీరా కృష్ణన్'));
await officer.getByLabel('Type NEW CODES to confirm').fill('NEW CODES');
await officer.getByRole('button', { name: 'Give everyone a new code' }).click();
await officer.getByText('New access codes issued to all 1 voter(s).').waitFor();
check('the officer can give every voter a new code in one click', true);
await officer.locator('input[type=file]').setInputFiles(path.join(FIX, 'voters-sample.csv'));
await officer.getByRole('button', { name: 'Import CSV' }).click();
await officer.getByText('Imported 5 voter(s).').waitFor();
check('the sample CSV imports 5 voters', await shows(officer, '6 voters'));

await officer.getByLabel('Voter ID').fill('V001');
await officer.getByLabel('Full name').fill('Someone Else');
await officer.getByRole('button', { name: 'Add voter' }).click();
await officer.getByText('is already on the roll').waitFor();
check('a duplicate voter ID is refused and the form keeps its values', (await officer.getByLabel('Full name').inputValue()) === 'Someone Else');

await officer.getByLabel('Search the roll').fill('Nair');
await officer.getByRole('button', { name: 'Search' }).click();
await officer.getByText('1 voter matching “Nair”').waitFor();
check('search narrows the roll', true);
await officer.getByRole('link', { name: 'Edit' }).first().click();
await officer.getByRole('heading', { name: 'Edit Bhaskar Nair' }).waitFor();
await officer.getByLabel(/Phone/).fill('9000099999');
await officer.getByRole('button', { name: 'Save changes' }).click();
await officer.getByText('Voter updated.').waitFor();
check('editing keeps the search and saves the change', officer.url().includes('q=Nair') && await shows(officer, '9000099999'));
await officer.getByRole('button', { name: 'New code', exact: true }).click();
await officer.getByText('New access code issued').waitFor();
check('a new access code can be issued', true);
const roll = await download(officer, 'Download roll (PDF)');
check('the roll downloads as a PDF', roll.isPdf && roll.size > 1000, JSON.stringify(roll));
// (a new code redirects to the full roll, as managevoter.php did)
await shot(officer, '04-voters');

/* ------------------------------------------------------------ candidates */
console.log('── CANDIDATES');
await officer.getByRole('link', { name: 'Candidates', exact: true }).click();
await officer.getByRole('heading', { name: 'Ballot paper' }).waitFor(); // the roll also has a "Voter ID" field
for (const [id, name, img] of [['V001', 'Anita Raman', 'cand1.png'], ['V002', 'Bhaskar Nair', 'cand2.jpg'], ['V003', 'Chitra Menon', null]]) {
  await officer.getByLabel('Voter ID').fill(id);
  await officer.getByLabel('Name on the ballot').fill(name);
  if (img) await officer.getByLabel('Photograph').setInputFiles(path.join(FIX, img));
  await officer.getByRole('button', { name: 'Add candidate' }).click();
  await officer.getByText('Candidate added to the ballot paper.').waitFor();
}
check('three candidates are standing', await shows(officer, '3 candidates standing'));
await officer.getByLabel('Candidate CSV file').setInputFiles(path.join(FIX, 'candidates-sample.csv'));
await officer.getByRole('button', { name: 'Import candidates' }).click();
await officer.getByText('Imported 2 candidate(s). Skipped: 1 not on the electoral roll.').waitFor();
check('candidates import from CSV, skipping one not on the roll', await shows(officer, '5 candidates standing'));
await officer.getByLabel('Voter ID').fill('NOPE');
await officer.getByLabel('Name on the ballot').fill('Ghost');
await officer.getByRole('button', { name: 'Add candidate' }).click();
await officer.getByText('Add them as a voter first').waitFor();
check('a candidate who is not on the roll is refused', true);
const imgs = await officer.locator('img.thumb').evaluateAll((els) => els.map((e) => e.naturalWidth));
check('candidate photos load', imgs.length === 2 && imgs.every((w) => w > 0), JSON.stringify(imgs));
const cl = await download(officer, 'Download candidate list (PDF)');
check('the candidate list downloads as a PDF with photos', cl.isPdf && cl.size > 5000, JSON.stringify(cl));
await shot(officer, '05-candidates');

/* ------------------------------------------------------------ cards */
console.log('── VOTER CARDS');
await officer.getByRole('link', { name: 'Voter cards' }).click();
await officer.getByRole('heading', { name: 'Print every card' }).waitFor();
await officer.getByLabel('Name on the cards').selectOption('both');
const cards = await download(officer, 'Download the card sheets (PDF)');
check('the card sheets download as a PDF', cards.isPdf && cards.size > 5000, JSON.stringify(cards));
await officer.getByLabel('Voter ID or name').fill('V003');
const one = await download(officer, 'Download one card');
check('a single card downloads', one.isPdf && one.name === 'V003_card.pdf', JSON.stringify(one));
await shot(officer, '06-cards');

/* ------------------------------------------------------------ officers */
console.log('── OFFICER ACCOUNTS');
await officer.getByRole('link', { name: 'Staff' }).click();
await officer.getByLabel('Username').fill('desk.ravi');
await officer.getByRole('button', { name: 'Create account' }).click();
await officer.locator('#tempPassword').waitFor();
const tempPw = (await officer.locator('#tempPassword').innerText()).trim();
check('a desk assistant account gets a one-time password', /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/.test(tempPw), tempPw);
const asst = await newPage('assistant');
await asst.goto(`${BASE}/admin/login`);
await asst.getByLabel('Username').fill('desk.ravi');
await asst.getByLabel('Password').fill(tempPw);
await asst.getByRole('button', { name: 'Sign in' }).click();
await asst.getByRole('heading', { name: 'My account' }).waitFor();
check('a one-time password must be replaced first', asst.url().endsWith('/admin/account'));
await asst.getByLabel('One-time password').fill(tempPw);
await asst.getByLabel('New password', { exact: true }).fill('quiet-mango-hill-5');
await asst.getByLabel('Repeat the new password').fill('quiet-mango-hill-5');
await asst.getByRole('button', { name: 'Change password' }).click();
await asst.getByRole('heading', { name: 'Dashboard' }).waitFor();
const menu = await asst.locator('.subnav').innerText();
check('a desk assistant sees only the desk menu', menu.includes('Voters') && !menu.includes('Candidates') && !menu.includes('Results') && !menu.includes('Staff'), menu);
check('a desk assistant cannot change the election stage', (await asst.getByRole('button', { name: 'Open voting' }).count()) === 0);
check('a desk assistant can see the desk code', await shows(asst, 'DESK-'));
await asst.getByRole('button', { name: 'Sign out' }).click();

/* ------------------------------------------------------------ open */
console.log('── OPEN THE BALLOT');
await officer.getByRole('link', { name: 'Dashboard' }).click();
await officer.getByRole('heading', { name: 'Election control' }).waitFor();
await officer.getByLabel('Choices per voter').fill('2');
await officer.getByRole('button', { name: 'Save' }).first().click();
await officer.getByText('Each voter may now choose up to 2 candidates.').waitFor();
await officer.getByRole('button', { name: 'Open voting' }).click();
await officer.getByText('Voting is now open.').waitFor();
check('voting opens and the header pill follows', await shows(officer.locator('.masthead'), 'Voting open'));
await shot(officer, '07-dashboard-open');

/* ------------------------------------------------------------ vote */
console.log('── VOTING');
await officer.goto(`${BASE}/admin/voters?q=V001`);
await officer.getByText('1 voter matching').waitFor();
const code = (await officer.locator('#voterTable tbody tr td').nth(4).innerText()).trim();

await officer.goto(`${BASE}/admin`);
await officer.locator('#deskCode').waitFor();
const deskCode = (await officer.locator('#deskCode').innerText()).trim();
check('the dashboard shows a desk code', /^DESK-[A-Z0-9]{8}$/.test(deskCode), deskCode);

console.log('── VOTING DESK');
const phone1 = await newPage('phone');
await phone1.goto(`${BASE}/vote`);
await phone1.getByText('This screen is for the voting desk').waitFor();
check('someone who knows the address cannot vote from their phone', (await phone1.getByLabel('Access code').count()) === 0);

const desk = await newPage('desk');
current = desk;
await desk.goto(BASE);
await desk.getByRole('link', { name: 'Start voting' }).click();
await desk.getByLabel('Desk code').fill('DESK-WRONG000');
await desk.getByRole('button', { name: 'Unlock this desk' }).click();
await desk.getByText('That is not the desk code').waitFor();
check('a wrong desk code is refused', true);
await desk.getByLabel('Desk code').fill(deskCode);
await desk.getByRole('button', { name: 'Unlock this desk' }).click();
await desk.getByLabel('Access code').waitFor();
check('the desk code unlocks the device', true);
check('the desk goes full screen', await desk.evaluate(() => Boolean(document.fullscreenElement)));
await desk.getByRole('button', { name: 'తెలుగు' }).click();
check('the voter screens switch to Telugu', await shows(desk, 'ఓటు వేయడానికి ప్రవేశించండి'));
await shot(desk, '08b-telugu-signin');
await desk.getByRole('button', { name: 'English' }).click();
await desk.getByRole('heading', { name: 'Sign in to vote' }).waitFor();
check('a desk shows no links out', (await desk.locator('a[href="/admin/login"], .masthead a').count()) === 0);
await desk.getByLabel('Access code').fill('WRONGCODE1');
await desk.getByRole('button', { name: 'Continue' }).click();
await desk.getByText('That access code is not on the roll').waitFor();
check('a wrong access code is refused', true);
await shot(desk, '08-voter-signin');
await desk.getByLabel('Access code').fill(code.toLowerCase());
await desk.getByRole('button', { name: 'Continue' }).click();
await desk.getByText('Official ballot paper').waitFor();
check('a valid code opens the ballot paper', (await text(desk)).includes('Mark up to 2 candidates'));
await desk.locator('.ballot__name', { hasText: 'Anita Raman' }).click();
await desk.locator('.ballot__name', { hasText: 'Chitra Menon' }).click();
check('the counter tracks the marks', (await desk.locator('.ballot__count').innerText()) === '2 of 2 marked');
check('a third mark is blocked', await desk.locator('input[type=checkbox]').nth(1).isDisabled());
await shot(desk, '09-ballot');
await desk.getByRole('button', { name: 'Cast my vote' }).click();
await desk.getByRole('button', { name: 'Confirm and cast' }).click();
await desk.getByText('Your vote has been recorded').waitFor();
check('the vote is recorded', (await text(desk)).includes('Your vote has been recorded'));
check('the desk is still full screen after a vote', await desk.evaluate(() => Boolean(document.fullscreenElement)));
check('the confirmation shows no name, choice or count', !/Anita|Chitra|marks? (was|were)|\b2\b/.test(await desk.locator('.receipt').innerText()));
await shot(desk, '10-vote-recorded');
await desk.getByRole('link', { name: 'Finish' }).click();
await desk.getByLabel('Access code').waitFor(); // a desk goes straight back to sign-in
await desk.getByLabel('Access code').fill(code);
await desk.getByRole('button', { name: 'Continue' }).click();
await desk.getByText('A vote has already been recorded for this card.').waitFor();
check('the same card cannot vote twice', true);

// Not you? Sign out of this ballot
await officer.goto(`${BASE}/admin/voters?q=V002`);
await officer.getByText('1 voter matching').waitFor();
const code2 = (await officer.locator('#voterTable tbody tr td').nth(4).innerText()).trim();
await desk.getByLabel('Access code').fill(code2);
await desk.getByRole('button', { name: 'Continue' }).click();
await desk.getByText('Official ballot paper').waitFor();
await desk.getByRole('button', { name: 'Not you? Sign out of this ballot' }).click();
await desk.getByText('Signed out. No vote was recorded.').waitFor();
check('a voter can leave the ballot without voting', true);

/* ------------------------------------------------------------ results */
console.log('── RESULTS');
const pub = await newPage('public');
current = pub;
await pub.goto(`${BASE}/results`);
await pub.getByText('Results have not been published yet.').waitFor();
check('results stay private until published', pub.url().endsWith('/admin/login'));

await officer.goto(`${BASE}/results`);
await officer.getByText('Candidates by votes').waitFor();
check('the officer sees the count', await shows(officer, 'Ballots cast'));
const decl = await download(officer, 'Download the declaration (PDF)');
check('the declaration downloads as a PDF', decl.isPdf, JSON.stringify(decl));
await shot(officer, '11-results');

await officer.getByRole('link', { name: 'Dashboard' }).click();
await officer.getByRole('heading', { name: 'Election control' }).waitFor();
await officer.getByRole('button', { name: 'Close voting' }).click();
await officer.getByText('Voting is now closed.').waitFor();
await officer.getByLabel('Public results page').selectOption('1');
await officer.getByRole('button', { name: 'Save' }).nth(1).click();
await officer.getByText('Results are now public.').waitFor();

await pub.goto(BASE);
await pub.getByRole('link', { name: 'See the results' }).click();
await pub.getByText('Final count').waitFor();
check('published results are public', true);
check('no phone numbers on the public results', !(await text(pub)).includes('98765'));
check('no PDF button for the public', (await pub.getByRole('button', { name: /declaration/ }).count()) === 0);
await shot(pub, '12-public-results');

await desk.goto(`${BASE}/vote`); // a reload drops full screen
await desk.getByRole('button', { name: 'Return to full screen' }).or(desk.getByText('Voting has closed')).first().waitFor();
if (await desk.getByRole('button', { name: 'Return to full screen' }).isVisible()) {
  check('leaving full screen asks for one tap, not the desk code', (await desk.locator('#resumeCode').count()) === 0);
  await desk.getByRole('button', { name: 'Return to full screen' }).click();
  check('one tap puts the desk back in full screen', await desk.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 5000 }).then(() => true, () => false));
}
await desk.getByText('Voting has closed').waitFor();
check('no one can sign in to vote after closing', true);
await desk.getByRole('button', { name: 'Officer', exact: true }).click();
await desk.locator('#officerDeskCode').fill('DESK-WRONG000');
await desk.getByRole('button', { name: 'End voting desk' }).click();
await desk.getByText('That is not the desk code.').waitFor();
check('the Officer button needs the desk code', true);
await desk.locator('#officerDeskCode').fill(deskCode);
await desk.getByRole('button', { name: 'End voting desk' }).click();
await desk.getByText('This device is no longer a voting desk.').waitFor();
check('the Officer button ends the desk and goes to the home page', new URL(desk.url()).pathname === '/');
check('the desk code turns the desk back into a normal device', !(await desk.evaluate(() => Boolean(document.fullscreenElement))));

/* ------------------------------------------------------------ old links */
const legacy = await newPage('legacy');
await legacy.goto(`${BASE}/voterlogin.php`);
check('old .php addresses redirect to the new pages', legacy.url().endsWith('/vote'));

/* ------------------------------------------------------------ phone size */
const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await phone.newPage();
await p.goto(BASE);
await p.waitForSelector('.hero__title');
await p.screenshot({ path: path.join(SHOTS, '13-phone-home.png'), fullPage: true });
const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check('no sideways scrolling on a phone', !overflow);

/* ------------------------------------------------------------ sign out */
await officer.getByRole('button', { name: 'Sign out' }).click();
await officer.waitForURL(`${BASE}/`);
await officer.goto(`${BASE}/admin`);
await officer.waitForURL(/\/admin\/login$/);
check('signing out locks the dashboard again', true);

await browser.close();

const csp = problems.filter((x) => /Content Security Policy|Refused to/i.test(x));
check('no Content-Security-Policy violations', csp.length === 0, csp.join('\n'));
const other = problems.filter((x) => !/Content Security Policy|Refused to/i.test(x)
  // 4xx are refusals the walkthrough provokes on purpose; 503 is "Not set up yet".
  && !/the server responded with a status of (401|403|409|422|429|503)/.test(x));
check('no unexpected browser errors', other.length === 0, other.join('\n'));

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
