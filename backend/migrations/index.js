'use strict';
/**
 * Versioned database migrations.
 *
 * Each migration has a version, a name, up(q) and down(q). They are written
 * to be safe to re-run (they check before they change), because MySQL does
 * not roll back schema changes inside a transaction. Applied versions are
 * recorded in schema_migrations. An advisory lock stops two app instances
 * from migrating at the same time.
 *
 * Before upgrading a live database, take a backup (mysqldump): that backup
 * is the supported rollback. down() exists for development and is lossy.
 */
const config = require('../config');

const MIGRATIONS = [
  require('./001-staff-and-telugu'),
  require('./002-elections'),
  require('./003-online-voting'),
];

/** Helpers each migration receives. */
function helpers(pool) {
  const q = async (sql, params = []) => (await pool.query(sql, params))[0];
  const db = config.db.name;
  return {
    q,
    async tableExists(table) {
      const r = await q('SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = ? AND table_name = ?', [db, table]);
      return Number(r[0].c) > 0;
    },
    async columnExists(table, column) {
      const r = await q('SELECT COUNT(*) AS c FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?', [db, table, column]);
      return Number(r[0].c) > 0;
    },
    async indexExists(table, index) {
      const r = await q('SELECT COUNT(*) AS c FROM information_schema.statistics WHERE table_schema = ? AND table_name = ? AND index_name = ?', [db, table, index]);
      return Number(r[0].c) > 0;
    },
    async constraintExists(table, name) {
      const r = await q('SELECT COUNT(*) AS c FROM information_schema.table_constraints WHERE table_schema = ? AND table_name = ? AND constraint_name = ?', [db, table, name]);
      return Number(r[0].c) > 0;
    },
    /** Name of the single-column UNIQUE index on table(column), if any. */
    async uniqueIndexOn(table, column) {
      const r = await q(
        `SELECT index_name AS n FROM information_schema.statistics
         WHERE table_schema = ? AND table_name = ? AND non_unique = 0 AND index_name <> 'PRIMARY'
         GROUP BY index_name HAVING COUNT(*) = 1 AND MAX(column_name) = ?`, [db, table, column]);
      return r.length ? (r[0].n || r[0].INDEX_NAME) : null;
    },
  };
}

/** Migrations start from the five tables of the PHP version; with fewer,
 *  the installer has not finished and will run the migrations itself. */
async function baseTablesExist(pool) {
  const h = helpers(pool);
  for (const t of ['admin', 'voters', 'candidates', 'ballots', 'settings']) {
    if (!(await h.tableExists(t))) return false;
  }
  return true;
}

/** Bring the database to the latest version. Returns the versions applied. */
async function migrate(pool) {
  if (!(await baseTablesExist(pool))) return []; // the installer has not run yet
  const h = helpers(pool);
  await h.q(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INT NOT NULL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  const conn = await pool.getConnection();
  const applied = [];
  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK('vsstovs_migrate', 60) AS got");
    if (Number(lock.got) !== 1) throw new Error('Another instance is migrating the database; try again shortly.');
    const done = new Set((await h.q('SELECT version FROM schema_migrations')).map((r) => Number(r.version)));
    for (const m of MIGRATIONS) {
      if (done.has(m.version)) continue;
      await m.up(h);
      await h.q('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [m.version, m.name]);
      applied.push(m.version);
      console.log(`[migrate] applied ${String(m.version).padStart(3, '0')} ${m.name}`);
    }
  } finally {
    try { await conn.query("SELECT RELEASE_LOCK('vsstovs_migrate')"); } catch { /* connection gone */ }
    conn.release();
  }
  return applied;
}

/** Undo migrations down to (not including) `target`. Lossy — development only. */
async function rollback(pool, target = 0) {
  const h = helpers(pool);
  const done = new Set((await h.q('SELECT version FROM schema_migrations')).map((r) => Number(r.version)));
  for (const m of [...MIGRATIONS].reverse()) {
    if (m.version <= target || !done.has(m.version)) continue;
    await m.down(h);
    await h.q('DELETE FROM schema_migrations WHERE version = ?', [m.version]);
    console.log(`[migrate] rolled back ${m.version} ${m.name}`);
  }
}

const LATEST = MIGRATIONS[MIGRATIONS.length - 1].version;

module.exports = { migrate, rollback, LATEST, MIGRATIONS };
