#!/usr/bin/env node
/**
 * Run the whole system locally, without Docker, with one command:
 *
 *     npm start
 *
 * It installs the dependencies the first time, checks that your MySQL is
 * reachable, starts the Express API (port 4000) and the React app (port 5173),
 * and opens the browser. Ctrl+C stops both.
 *
 * Database settings come from .env.local (created on the first run with the
 * XAMPP defaults: root, no password, database online_election).
 * Works on Windows, macOS and Linux.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(root, 'backend');
const frontendDir = path.join(root, 'frontend');
const envFile = path.join(root, '.env.local');
const isWin = process.platform === 'win32';

const say = (msg) => console.log(`\x1b[35m[vsstovs]\x1b[0m ${msg}`);
const fail = (msg) => { console.error(`\x1b[31m[vsstovs]\x1b[0m ${msg}`); process.exit(1); };

const [major] = process.versions.node.split('.').map(Number);
if (major < 20) fail(`Node.js 20 or newer is needed (you have ${process.versions.node}). Install it from https://nodejs.org`);

/* ---------------------------------------------------------- .env.local */
if (!fs.existsSync(envFile)) {
  fs.writeFileSync(envFile, [
    '# Local settings for `npm start` (git-ignored). Edit to match your MySQL.',
    '# XAMPP defaults: user root, no password.',
    'DB_HOST=127.0.0.1',
    'DB_PORT=3306',
    'DB_USER=root',
    'DB_PASS=',
    'DB_NAME=online_election',
    '# Cloud MySQL (TiDB Cloud, Aiven, AWS RDS…): set DB_SSL=true, and DB_SSL_CA',
    '# to the CA certificate file if the provider gives you one (Aiven: ca.pem).',
    'DB_SSL=false',
    'DB_SSL_CA=',
    `SESSION_SECRET=${crypto.randomBytes(32).toString('hex')}`,
    'APP_NAME=VSSTOVS Committee Election',
    'APP_TIMEZONE=Asia/Kolkata',
    'API_PORT=4000',
    'WEB_PORT=5173',
    '',
  ].join('\n'));
  say('Created .env.local with XAMPP defaults (root, no password). Edit it if your MySQL differs.');
}

const env = {};
for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
}
const API_PORT = env.API_PORT || '4000';
const WEB_PORT = env.WEB_PORT || '5173';

/* -------------------------------------------------------- dependencies */
for (const dir of [backendDir, frontendDir]) {
  if (!fs.existsSync(path.join(dir, 'node_modules'))) {
    say(`Installing dependencies in ${path.basename(dir)}/ (first run only)…`);
    const r = spawnSync(isWin ? 'npm.cmd' : 'npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit', shell: isWin });
    if (r.status !== 0) fail(`npm ci failed in ${path.basename(dir)}/`);
  }
}

/* ---------------------------------------------------------- MySQL check */
const requireBackend = createRequire(path.join(backendDir, 'package.json'));
const mysql = requireBackend('mysql2/promise');
const useSsl = ['true', '1', 'yes', 'required'].includes(String(env.DB_SSL || '').toLowerCase());
let ssl;
if (useSsl) {
  ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (env.DB_SSL_CA) {
    const caPath = path.resolve(root, env.DB_SSL_CA);
    if (!fs.existsSync(caPath)) fail(`DB_SSL_CA points to ${caPath}, which does not exist.`);
    ssl.ca = fs.readFileSync(caPath, 'utf8');
    env.DB_SSL_CA = caPath;
  }
}
const where = `${env.DB_HOST || '127.0.0.1'}:${env.DB_PORT || 3306}`;
try {
  const c = await mysql.createConnection({
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASS || '',
    connectTimeout: 10000,
    ssl,
  });
  await c.end();
  say(`MySQL reachable at ${where} as ${env.DB_USER || 'root'}${useSsl ? ' (encrypted)' : ''}`);
} catch (e) {
  const code = e.code || '';
  const msg = String(e.message || '');
  let help;
  if (/ACCESS_DENIED/.test(code)) {
    help = [`MySQL at ${where} refused the login for "${env.DB_USER || 'root'}" (${code}).`,
      '  • Check DB_USER and DB_PASS in .env.local.',
      '  • On Ubuntu, root cannot log in with a password: create a separate user (see README).',
      '  • Cloud database? Some refuse the login unless DB_SSL=true is set.'];
  } else if (/secure transport|SSL|TLS|CERT|certificate/i.test(code + msg)) {
    help = [`The encrypted connection to ${where} failed (${code || msg}).`,
      '  • Cloud databases need DB_SSL=true in .env.local.',
      '  • If your provider gave you a CA file (Aiven: ca.pem), set DB_SSL_CA to its path.'];
  } else if (/ENOTFOUND|EAI_AGAIN/.test(code)) {
    help = [`The host "${env.DB_HOST}" could not be found. Check DB_HOST in .env.local.`];
  } else if (/ETIMEDOUT|ECONNREFUSED|EHOSTUNREACH/.test(code)) {
    help = [`Nothing is answering at ${where} (${code}).`,
      '  • Local MySQL: start it (XAMPP control panel → Start, or: sudo service mysql start).',
      '  • Cloud MySQL: check DB_HOST and DB_PORT, and that your network allows that port.'];
  } else {
    help = [`Cannot connect to MySQL at ${where}: ${code || msg}`];
  }
  fail(help.join('\n'));
}

/* ------------------------------------------------------- run both parts */
const children = [];
function run(name, color, cmd, args, cwd, extraEnv) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) out.write(tag + l + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!stopping) { say(`${name} stopped (exit ${code}). Shutting down.`); stop(code || 1); }
  });
  children.push(child);
  return child;
}

let stopping = false;
function stop(code = 0) {
  stopping = true;
  for (const c of children) { try { c.kill(); } catch { /* already gone */ } }
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

run('api', 36, process.execPath, ['--watch', 'server.js'], backendDir, {
  NODE_ENV: 'development',
  PORT: API_PORT,
  DB_HOST: env.DB_HOST || '127.0.0.1',
  DB_PORT: env.DB_PORT || '3306',
  DB_USER: env.DB_USER || 'root',
  DB_PASS: env.DB_PASS || '',
  DB_NAME: env.DB_NAME || 'online_election',
  SESSION_SECRET: env.SESSION_SECRET,
  APP_NAME: env.APP_NAME || 'VSSTOVS Committee Election',
  APP_TIMEZONE: env.APP_TIMEZONE || 'Asia/Kolkata',
  DB_SSL: useSsl ? 'true' : 'false',
  DB_SSL_CA: env.DB_SSL_CA || '',
  TRUST_PROXY: '1', // the Vite dev server forwards /api, like nginx does
});

// Wait until the API answers before starting the web app.
const deadline = Date.now() + 30000;
for (;;) {
  try {
    const r = await fetch(`http://127.0.0.1:${API_PORT}/readyz`);
    if (r.ok) break;
  } catch { /* not up yet */ }
  if (Date.now() > deadline) { say('The API did not start within 30 s — see the [api] lines above.'); stop(1); break; }
  await new Promise((r) => setTimeout(r, 500));
}

const viteArgs = [path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', WEB_PORT, '--strictPort'];
if (!process.env.NO_OPEN) viteArgs.push('--open');
run('web', 32, process.execPath, viteArgs, frontendDir, { VITE_API_PROXY: `http://127.0.0.1:${API_PORT}` });

say(`Open http://localhost:${WEB_PORT}  — press Ctrl+C to stop.`);
