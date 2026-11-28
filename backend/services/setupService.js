'use strict';
/**
 * First-run setup (setup.php): creates the tables, upgrades an older
 * database, and registers the first administrator. Locks itself once an
 * administrator exists.
 */
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../config/db');
const adminModel = require('../models/adminModel');
const { TABLES, DEFAULT_SETTINGS, REQUIRED_TABLES } = require('../models/schema');
const { randomCode } = require('../utils/helpers');
const passwords = require('./passwordService');

let tablesKnownPresent = false;

/** True once every application table exists (cached: tables are never dropped by the app). */
async function tablesPresent() {
  if (tablesKnownPresent) return true;
  const [r] = await db.getPool().query(
    `SELECT COUNT(*) AS c FROM information_schema.tables
     WHERE table_schema = ? AND table_name IN (?)`,
    [config.db.name, REQUIRED_TABLES]
  );
  tablesKnownPresent = Number(r[0].c) === REQUIRED_TABLES.length;
  return tablesKnownPresent;
}

async function adminExists() {
  try {
    return (await adminModel.count()) > 0;
  } catch (err) {
    if (err.errno === 1146) return false; // table not created yet
    throw err;
  }
}

function validate({ username, password, confirm }) {
  const errors = [];
  if (username === '' || Buffer.byteLength(username, 'utf8') > 50) errors.push('Choose a username of 1–50 characters.');
  errors.push(...passwords.check(password, username));
  if (password !== confirm) errors.push('The two passwords do not match.');
  return errors;
}

/** Run the installer. Returns { done: [...], errors: [...], adminExists }. */
async function install({ username, password, confirm }) {
  const done = [];
  const errors = validate({ username, password, confirm });
  if (errors.length) return { done, errors, adminExists: false };

  const pool = db.getPool();
  try {
    /* ---------- tables ---------- */
    for (const ddl of TABLES) {
      await pool.query(ddl);
    }
    done.push('Tables created.');

    /* ---------- upgrade an existing database ---------- */
    const [cols] = await pool.query('SHOW COLUMNS FROM voters');
    if (!cols.some((c) => c.Field === 'qr_token')) {
      await pool.query('ALTER TABLE voters ADD COLUMN qr_token CHAR(10) NULL AFTER phone');
      done.push('Added the qr_token column to your existing voters table.');
    }

    /* Give every voter without one a unique access code. */
    const [missing] = await pool.query("SELECT id FROM voters WHERE qr_token IS NULL OR qr_token = ''");
    let filled = 0;
    for (const { id } of missing) {
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          await pool.execute('UPDATE voters SET qr_token = ? WHERE id = ?', [randomCode(10), id]);
          filled += 1;
          break;
        } catch (err) {
          if (err.errno !== 1062) throw err; // astronomically unlikely collision — try again
        }
      }
    }
    if (filled) done.push(`Issued access codes to ${filled} existing voter(s).`);

    /* Make the column unique now that it is populated. */
    try {
      await pool.query('ALTER TABLE voters MODIFY qr_token CHAR(10) NOT NULL');
      await pool.query('ALTER TABLE voters ADD UNIQUE KEY uniq_qr_token (qr_token)');
    } catch {
      /* already unique — fine */
    }

    /* ---------- defaults ---------- */
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      await pool.execute('INSERT IGNORE INTO settings (skey, svalue) VALUES (?, ?)', [k, v]);
    }

    /* ---------- bring the schema to the latest version ---------- */
    await require('../migrations').migrate(pool);

    /* ---------- the administrator ---------- */
    const hash = await bcrypt.hash(password, config.bcryptCost);
    await adminModel.create(username, hash, undefined, 'super_admin'); // the first account can do everything
    done.push(`Administrator "${username}" created.`);
    tablesKnownPresent = false;
    return { done, errors, adminExists: true };
  } catch (err) {
    if (err.errno === 1062 && /admin/.test(err.sqlMessage || '')) {
      // Two installers raced; the other one won.
      return { done, errors: ['An administrator already exists.'], adminExists: true };
    }
    if (err.sqlMessage) {
      errors.push(`Database error: ${err.sqlMessage}`);
      return { done, errors, adminExists: false };
    }
    throw err;
  }
}

module.exports = { install, adminExists, tablesPresent };
