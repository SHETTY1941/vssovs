'use strict';
/**
 * Test harness. Each test file gets a fresh database, the real Express app on
 * a random port, and "browsers" with their own cookie jars — the same shape
 * as the original curl-based suite in legacy-php/tests/.
 *
 * Needs a reachable MySQL/MariaDB. Configure with TEST_DB_HOST, TEST_DB_PORT,
 * TEST_DB_USER, TEST_DB_PASS (defaults: localhost, 3306, root, '').
 */
const path = require('path');
const fs = require('fs');
const os = require('os');

const dbName = process.env.TEST_DB_NAME || `vsstovs_test_${process.pid}`;
process.env.NODE_ENV = 'test';
process.env.DB_HOST = process.env.TEST_DB_HOST || process.env.DB_HOST || 'localhost';
process.env.DB_PORT = process.env.TEST_DB_PORT || process.env.DB_PORT || '3306';
process.env.DB_USER = process.env.TEST_DB_USER || process.env.DB_USER || 'root';
process.env.DB_PASS = process.env.TEST_DB_PASS ?? process.env.DB_PASS ?? '';
process.env.DB_NAME = dbName;
process.env.SESSION_SECRET = 'test-secret';
process.env.TRUST_PROXY = '0';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'vsstovs-uploads-'));
process.env.ADMIN_LOGIN_IP_LIMIT = '1000';
process.env.BCRYPT_COST = process.env.BCRYPT_COST || '4'; // fast hashing in tests only
if (process.env.TEST_DB_SSL) process.env.DB_SSL = process.env.TEST_DB_SSL;
if (process.env.TEST_DB_SSL_CA) process.env.DB_SSL_CA = process.env.TEST_DB_SSL_CA;

const mysql = require('mysql2/promise');
const app = require('../app');
const db = require('../config/db');

const OFFICER = { username: 'officer', password: 'election2026' };

let server;
let base;
let rootConn;

async function start() {
  rootConn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    multipleStatements: true,
    ssl: db.sslOptions(),
  });
  await rootConn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  return base;
}

async function stop() {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  await rootConn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await rootConn.end();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
}

/** Run SQL against the test database and return the first column of the first row. */
async function sql(query, params = []) {
  await rootConn.query(`USE \`${dbName}\``);
  const [r] = await rootConn.query(query, params);
  if (!Array.isArray(r)) return r;
  if (!r.length) return null;
  const v = Object.values(r[0])[0];
  return v === null ? null : String(v);
}

/** A browser: keeps its own cookies and CSRF token. */
class Client {
  constructor() {
    this.cookies = new Map();
    this.token = null;
  }

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  absorb(res) {
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of set) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      if (/expires=Thu, 01 Jan 1970/i.test(c) || v === '') this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    this.lastSetCookie = set;
  }

  async raw(method, url, { json, form, headers = {}, csrf = true } = {}) {
    const h = { ...headers };
    if (this.cookies.size) h.Cookie = this.cookieHeader();
    let body;
    if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    if (csrf && method !== 'GET') {
      if (!this.token) await this.refreshToken();
      h['X-CSRF-Token'] = this.token;
      if (this.cookies.size) h.Cookie = this.cookieHeader();
    }
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    this.absorb(res);
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }

  async refreshToken() {
    const r = await this.raw('GET', '/api/csrf');
    this.token = r.data.token;
    return this.token;
  }

  get(url, opts) { return this.raw('GET', url, opts); }
  post(url, json, opts = {}) { return this.raw('POST', url, { ...opts, json }); }
  put(url, json, opts = {}) { return this.raw('PUT', url, { ...opts, json }); }
  del(url, opts) { return this.raw('DELETE', url, opts); }
  upload(method, url, fields, files = {}) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [k, f] of Object.entries(files)) fd.append(k, new Blob([f.data], { type: f.type }), f.name);
    return this.raw(method, url, { form: fd });
  }
}

/** Install, sign the officer in. Voting desks are switched off unless asked
 *  for, so the older suites keep testing exactly what the PHP version did. */
async function installAndLogin({ requireDesk = false } = {}) {
  const officer = new Client();
  await officer.post('/api/setup', { ...OFFICER, confirm: OFFICER.password });
  const r = await officer.post('/api/admin/login', OFFICER);
  if (r.status !== 200) throw new Error(`officer login failed: ${JSON.stringify(r.data)}`);
  if (!requireDesk) await officer.post('/api/admin/desk/required', { required: '0' });
  return officer;
}

function flashText(r) {
  return (r.data && r.data.flash ? r.data.flash.map((f) => f.message).join(' | ') : '') + (r.data && r.data.error ? r.data.error : '');
}

module.exports = { start, stop, sql, Client, installAndLogin, flashText, OFFICER, dbName };
