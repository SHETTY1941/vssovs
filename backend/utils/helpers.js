'use strict';
/**
 * Shared helpers ported from includes/functions.php, plus a few small
 * functions that reproduce PHP's behaviour exactly where the original logic
 * relied on it ((int) casts, round(), date()).
 */
const crypto = require('crypto');
const config = require('../config');

/** A URL-safe random string, used for QR access codes and photo filenames.
 *  Same alphabet as before: no 0/O/1/I, so it can be read aloud. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function randomCode(length = 10) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return out;
}

/** PHP's (int) cast: leading numeric part of a string, else 0. */
function phpInt(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value !== 'string') return 0;
  const m = value.trim().match(/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/);
  if (!m) return 0;
  const n = Math.trunc(Number(m[0]));
  return Number.isFinite(n) ? n : 0;
}

/** PHP's round(): half away from zero, decimal-safe. */
function phpRound(value, precision = 0) {
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const r = Number(`${Math.round(Number(`${abs}e${precision}`))}e-${precision}`);
  return sign * r;
}

/** Trim like PHP's trim() on a value that may be missing or not a string. */
function str(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return String(value).trim();
  return value.trim();
}

/** First letter of a name, used when a candidate has no photograph. */
function initial(name) {
  const n = str(name);
  if (n === '') return '?';
  return Array.from(n)[0];
}

/** PHP's filter_var(..., FILTER_VALIDATE_EMAIL): dot-atom or quoted local
 *  part, hostname or [IPv4] domain. Checked against PHP on sample addresses. */
function isValidEmail(email) {
  if (typeof email !== 'string' || email.length > 320) return false;
  const at = email.lastIndexOf('@');
  if (at < 1) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const atom = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
  const localOk = new RegExp(`^${atom}(\\.${atom})*$`).test(local)
    || /^"(?:[^"\\\r\n]|\\.)+"$/.test(local);
  if (!localOk || local.length > 64) return false;
  const label = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
  const hostOk = new RegExp(`^${label}(\\.${label})+$`).test(domain);
  const ipOk = /^\[(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}\]$/.test(domain);
  return hostOk || ipOk;
}

const GENDERS = ['Male', 'Female', 'Other'];

/** Parts of "now" in the election's timezone. */
function nowParts() {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: config.app.timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return p;
}

/** date('Y-m-d H:i:s') in the configured timezone — used for ballots.cast_at. */
function mysqlNow() {
  const p = nowParts();
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** date('j F Y') — the footer date. */
function longDate() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: config.app.timezone, day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date());
}

module.exports = {
  randomCode, phpInt, phpRound, str, initial, isValidEmail, GENDERS, mysqlNow, longDate,
};
