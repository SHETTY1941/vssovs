'use strict';
/** Password rules and one-time passwords for officer accounts. */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');

const COMMON = new Set([
  'password123', 'password1234', '1234567890', '12345678910', 'qwertyuiop', 'iloveyou12',
  'admin12345', 'administrator', 'election123', 'election2024', 'election2025', 'welcome123',
  'letmein1234', 'passw0rd123', 'abcdefghij', 'qwerty12345', '0987654321', '1111111111',
]);

/** Returns a list of problems; empty means the password is acceptable. */
function check(password, username = '') {
  const problems = [];
  const bytes = Buffer.byteLength(password || '', 'utf8');
  if ((password || '').length < 10) problems.push('The password needs at least 10 characters.');
  if (bytes > 72) problems.push('The password can be at most 72 bytes long.');
  if (username && password && password.toLowerCase().includes(username.toLowerCase())) {
    problems.push('The password must not contain the username.');
  }
  if (password && (COMMON.has(password.toLowerCase()) || /^(.)\1+$/.test(password))) {
    problems.push('That password is too easy to guess. Choose another.');
  }
  return problems;
}

const hash = (password) => bcrypt.hash(password, config.bcryptCost);

/** A one-time password the officer reads out or writes down: 4 groups of 4. */
function temporary() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += alphabet[crypto.randomInt(0, alphabet.length)];
    groups.push(s);
  }
  return groups.join('-');
}

module.exports = { check, hash, temporary };
