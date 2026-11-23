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

/** Run fn(conn) inside a transaction; commit on success, roll back on any error. */
async function transaction(fn) {
  const conn = await db.getPool().getConnection();
  try {
    await conn.beginTransaction();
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
