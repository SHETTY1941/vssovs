'use strict';
/** Election settings (the `settings` table), as in functions.php. */
const { rows, run } = require('./db');

async function all(conn) {
  try {
    const r = await rows('SELECT skey, svalue FROM settings', [], conn);
    return Object.fromEntries(r.map((x) => [x.skey, x.svalue]));
  } catch (err) {
    if (err.errno === 1146) return {}; // table not created yet — setup hasn't run
    throw err; // a real database fault must not be hidden
  }
}

async function get(key, fallback = '', conn) {
  const s = await all(conn);
  return Object.prototype.hasOwnProperty.call(s, key) ? s[key] : fallback;
}

async function set(key, value, conn) {
  await run(
    `INSERT INTO settings (skey, svalue) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE svalue = VALUES(svalue)`,
    [key, String(value)],
    conn
  );
}

module.exports = { all, get, set };
