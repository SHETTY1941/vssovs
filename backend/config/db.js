'use strict';
/**
 * Database connection (replaces includes/db.php).
 *
 * The PHP version connected to the server without naming a database so that
 * a missing database was something setup.php could create. Here the same
 * idea runs once, lazily: the first request that needs MySQL makes sure the
 * database exists and the session table is there, then opens the pool.
 * If MySQL is down, the request fails with DB_DOWN and the next one retries.
 */
const fs = require('fs');
const mysql = require('mysql2/promise');
const config = require('./index');

/** TLS options for a cloud database: verify the server, never accept a bad certificate. */
function sslOptions(db = config.db) {
  if (!db.ssl) return undefined;
  const opts = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (db.sslCa) opts.ca = fs.readFileSync(db.sslCa, 'utf8');
  return opts;
}

let pool = null;
let readyPromise = null;

const baseOptions = {
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.pass,
  charset: 'utf8mb4',
  // Dates come back as strings, exactly as mysqli returned them.
  dateStrings: true,
  // Never allow several statements in one call: one more lock on the door
  // against SQL injection.
  multipleStatements: false,
  ssl: sslOptions(),
};

async function init() {
  // 1. reach the server
  const admin = await mysql.createConnection(baseOptions);
  try {
    // 2. make sure the database exists (name validated in config)
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.name}\`
       DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } catch (err) {
    // Hosted databases often give an account one database and no right to
    // create others. If it already exists, carry on; if not, the pool below
    // fails with a clear "unknown database" error.
    if (![1044, 1045, 1227, 1142].includes(err.errno)) throw err;
  } finally {
    await admin.end();
  }

  // 3. open the pool on that database
  const p = mysql.createPool({
    ...baseOptions,
    database: config.db.name,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    timezone: 'Z',
    // Cloud databases close idle connections (TiDB Cloud, most proxies).
    // Keep the connections alive while in use and let idle ones go after a
    // minute, so the pool rarely holds one the server has already dropped.
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    maxIdle: 3,
    idleTimeout: 60000,
  });
  retryDroppedConnections(p);
  // Every connection works in UTC, so NOW(), UNIX_TIMESTAMP() and stored
  // security timestamps agree whatever the database server's own zone is.
  p.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));

  // 4. server-side session storage (the PHP session files' replacement)
  await p.query(`CREATE TABLE IF NOT EXISTS sessions (
      session_id VARCHAR(128) NOT NULL PRIMARY KEY,
      expires    INT UNSIGNED NOT NULL,
      data       MEDIUMTEXT   NOT NULL,
      INDEX idx_sessions_expires (expires)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  // 5. candidate photos, when PHOTO_STORAGE=database
  await p.query(`CREATE TABLE IF NOT EXISTS photos (
      filename   VARCHAR(64)  NOT NULL PRIMARY KEY,
      mime       VARCHAR(32)  NOT NULL,
      data       MEDIUMBLOB   NOT NULL,
      created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  // 6. bring an older election database up to date (versioned migrations)
  await require('../migrations').migrate(p);

  pool = p;
  return p;
}

/** The database dropped this connection (idle timeout, proxy reset): safe to retry on a fresh one. */
const DROPPED = new Set(['ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'EPIPE', 'ER_CLIENT_INTERACTION_TIMEOUT']);
function isDropped(err) {
  return Boolean(err && DROPPED.has(err.code));
}

/**
 * A query sent on a connection the server had already closed fails before it
 * runs. Retry it on a fresh connection (the broken one is discarded by
 * the pool). Transactions retry separately, in models/db.js.
 */
const MAX_RETRIES = 5;
function retryDroppedConnections(p) {
  for (const method of ['query', 'execute']) {
    const original = p[method].bind(p);
    p[method] = async (...args) => {
      // Several idle connections may have been dropped at once; each failed
      // attempt discards one, so a few tries always reach a live connection.
      for (let attempt = 0; ; attempt++) {
        try {
          return await original(...args);
        } catch (err) {
          if (!isDropped(err) || attempt >= MAX_RETRIES) throw err;
        }
      }
    };
  }
}

/** Resolves with the pool once MySQL is reachable; retries on the next call if not. */
function ready() {
  if (!readyPromise) {
    readyPromise = init().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

function getPool() {
  if (!pool) {
    throw Object.assign(new Error('Database pool used before ready()'), { code: 'DB_NOT_READY' });
  }
  return pool;
}

async function close() {
  if (pool) {
    await pool.end();
    pool = null;
    readyPromise = null;
  }
}

/** Errors that mean "MySQL is not answering" rather than "this query is wrong". */
const CONNECTION_ERRORS = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH', 'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR',
  'DB_NOT_READY', 'EAI_AGAIN', 'ER_CON_COUNT_ERROR', 'HANDSHAKE_SSL_ERROR',
  'ER_SECURE_TRANSPORT_REQUIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_HAS_EXPIRED',
]);

function isConnectionError(err) {
  return Boolean(err && (CONNECTION_ERRORS.has(err.code) || err.fatal === true));
}

module.exports = { ready, getPool, close, isConnectionError, isDropped, sslOptions, MAX_RETRIES };
