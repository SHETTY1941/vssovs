'use strict';
/** Run a query on a transaction connection when given one, else on the pool. */
const db = require('../config/db');

function exec(conn) {
  return conn || db.getPool();
}

async function rows(sql, params = [], conn) {
  const [r] = await exec(conn).execute(sql, params);
  return r;
}

async function one(sql, params = [], conn) {
  const r = await rows(sql, params, conn);
  return r[0] || null;
}

async function scalar(sql, params = [], conn) {
  const r = await one(sql, params, conn);
  return r ? Number(Object.values(r)[0]) : 0;
}

async function run(sql, params = [], conn) {
  const [r] = await exec(conn).execute(sql, params);
  return r;
}

/**
 * Start a transaction. A pooled connection may have been dropped by the
 * server while idle; that shows up at BEGIN, before anything is written,
 * so the broken connection is thrown away and a fresh one is used.
 */
async function begin() {
  for (let attempt = 0; ; attempt++) {
    const conn = await db.getPool().getConnection();
    try {
      await conn.beginTransaction();
      return conn;
    } catch (err) {
      try { conn.destroy(); } catch { /* already closed */ }
      if (!db.isDropped(err) || attempt >= db.MAX_RETRIES) throw err;
    }
  }
}

/** Run fn(conn) inside a transaction; commit on success, roll back on any error. */
async function transaction(fn) {
  const conn = await begin();
  try {
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch { /* connection may be gone */ }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { rows, one, scalar, run, transaction };
