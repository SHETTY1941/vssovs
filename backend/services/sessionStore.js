'use strict';
/**
 * A small MySQL session store for express-session.
 *
 * PHP kept sessions in files on the server; here they live in the `sessions`
 * table so they survive a backend restart and work with more than one backend
 * container. Only an opaque ID travels in the cookie. Expiry is idle-based,
 * like PHP's session.gc_maxlifetime.
 */
const session = require('express-session');
const db = require('../config/db');

class MySQLSessionStore extends session.Store {
  constructor({ idleSeconds }) {
    super();
    this.idleSeconds = idleSeconds;
    this.lastSweep = 0;
  }

  expiry() {
    return Math.floor(Date.now() / 1000) + this.idleSeconds;
  }

  async sweep() {
    const now = Date.now();
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    try {
      await db.getPool().execute('DELETE FROM sessions WHERE expires < ?', [Math.floor(now / 1000)]);
    } catch {
      /* best effort, like PHP's probabilistic garbage collector */
    }
  }

  get(sid, cb) {
    db.getPool()
      .execute('SELECT data, expires FROM sessions WHERE session_id = ?', [sid])
      .then(([rows]) => {
        this.sweep();
        if (!rows.length || rows[0].expires < Math.floor(Date.now() / 1000)) return cb(null, null);
        return cb(null, JSON.parse(rows[0].data));
      })
      .catch(cb);
  }

  set(sid, sess, cb) {
    db.getPool()
      .execute(
        `INSERT INTO sessions (session_id, expires, data) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE expires = VALUES(expires), data = VALUES(data)`,
        [sid, this.expiry(), JSON.stringify(sess)]
      )
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }

  touch(sid, sess, cb) {
    db.getPool()
      .execute('UPDATE sessions SET expires = ? WHERE session_id = ?', [this.expiry(), sid])
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }

  destroy(sid, cb) {
    db.getPool()
      .execute('DELETE FROM sessions WHERE session_id = ?', [sid])
      .then(() => cb && cb(null))
      .catch((e) => cb && cb(e));
  }
}

module.exports = MySQLSessionStore;
