'use strict';
/**
 * Many elections. The single election that existed until now becomes
 * election #1 (LOCAL), built from the old settings rows, and every voter,
 * candidate and ballot is tagged with it. The settings rows are kept.
 * Staff with the old all-powerful "officer" role become "super_admin", so
 * nobody loses any permission they had.
 */
const config = require('../config');

const SCOPED = [
  // table, unique column to re-scope (or null), FK name, unique name
  ['voters', 'voterid', 'fk_voters_election', 'uniq_voters_election_voterid'],
  ['candidates', 'voterid', 'fk_candidates_election', 'uniq_candidates_election_voterid'],
  ['ballots', null, 'fk_ballots_election', null],
];

module.exports = {
  version: 2,
  name: 'elections',
  async up(h) {
    await h.q(`CREATE TABLE IF NOT EXISTS elections (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        description TEXT NULL,
        mode ENUM('local','online') NOT NULL DEFAULT 'local',
        status ENUM('setup','open','closed') NOT NULL DEFAULT 'setup',
        votes_per_voter INT NOT NULL DEFAULT 1,
        results_public TINYINT(1) NOT NULL DEFAULT 0,
        election_date DATE NULL,
        registration_starts_at DATETIME NULL,
        registration_ends_at DATETIME NULL,
        voting_starts_at DATETIME NULL,
        voting_ends_at DATETIME NULL,
        desk_code VARCHAR(20) NULL,
        desk_epoch INT NOT NULL DEFAULT 1,
        desk_required TINYINT(1) NOT NULL DEFAULT 1,
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_elections_desk_code (desk_code),
        INDEX idx_elections_mode_status (mode, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    /* Election #1 from the old settings. */
    const [{ c }] = await h.q('SELECT COUNT(*) AS c FROM elections');
    if (Number(c) === 0) {
      const s = {};
      if (await h.tableExists('settings')) {
        for (const r of await h.q('SELECT skey, svalue FROM settings')) s[r.skey] = r.svalue;
      }
      const status = ['setup', 'open', 'closed'].includes(s.election_status) ? s.election_status : 'setup';
      await h.q(
        `INSERT INTO elections (id, name, mode, status, votes_per_voter, results_public, desk_code, desk_epoch, desk_required)
         VALUES (1, ?, 'local', ?, ?, ?, ?, ?, ?)`,
        [config.app.name, status, Math.max(1, parseInt(s.votes_per_voter || '1', 10) || 1),
          s.results_public === '1' ? 1 : 0, s.desk_code || null,
          Math.max(1, parseInt(s.desk_epoch || '1', 10) || 1), s.desk_required === '0' ? 0 : 1]);
      if (await h.tableExists('settings')) {
        await h.q("INSERT INTO settings (skey, svalue) VALUES ('default_election_id', '1') ON DUPLICATE KEY UPDATE svalue = svalue");
      }
    }

    /* Tag voters, candidates and ballots with their election. */
    for (const [table, uniqueCol, fk, uniq] of SCOPED) {
      if (!(await h.columnExists(table, 'election_id'))) {
        await h.q(`ALTER TABLE \`${table}\` ADD COLUMN election_id INT NOT NULL DEFAULT 1`);
        await h.q(`ALTER TABLE \`${table}\` ALTER COLUMN election_id DROP DEFAULT`);
      }
      if (uniqueCol && uniq && !(await h.indexExists(table, uniq))) {
        const old = await h.uniqueIndexOn(table, uniqueCol);
        await h.q(`ALTER TABLE \`${table}\` ADD UNIQUE KEY ${uniq} (election_id, ${uniqueCol})`);
        if (old) await h.q(`ALTER TABLE \`${table}\` DROP INDEX \`${old}\``);
      }
      if (!(await h.constraintExists(table, fk))) {
        await h.q(`ALTER TABLE \`${table}\` ADD CONSTRAINT ${fk} FOREIGN KEY (election_id) REFERENCES elections(id)`);
      }
    }

    /* Roles: append super_admin (TiDB only allows appending ENUM values). */
    await h.q("ALTER TABLE admin MODIFY role ENUM('officer','assistant','super_admin') NOT NULL DEFAULT 'officer'");
    await h.q("UPDATE admin SET role = 'super_admin' WHERE role = 'officer'");
  },

  async down(h) {
    const [e1] = await h.q('SELECT * FROM elections WHERE id = 1');
    if (e1 && (await h.tableExists('settings'))) {
      const put = (k, v) => h.q('INSERT INTO settings (skey, svalue) VALUES (?, ?) ON DUPLICATE KEY UPDATE svalue = VALUES(svalue)', [k, String(v)]);
      await put('election_status', e1.status);
      await put('votes_per_voter', e1.votes_per_voter);
      await put('results_public', e1.results_public ? '1' : '0');
      if (e1.desk_code) await put('desk_code', e1.desk_code);
      await put('desk_epoch', e1.desk_epoch);
      await put('desk_required', e1.desk_required ? '1' : '0');
    }
    await h.q("UPDATE admin SET role = 'officer' WHERE role = 'super_admin'");
    await h.q("ALTER TABLE admin MODIFY role ENUM('officer','assistant') NOT NULL DEFAULT 'officer'");
    for (const [table, uniqueCol, fk, uniq] of [...SCOPED].reverse()) {
      await h.q(`DELETE FROM \`${table}\` WHERE election_id <> 1`);
      if (await h.constraintExists(table, fk)) await h.q(`ALTER TABLE \`${table}\` DROP FOREIGN KEY ${fk}`);
      if (uniqueCol && (await h.indexExists(table, uniq))) {
        await h.q(`ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${uniqueCol}\` (${uniqueCol})`);
        await h.q(`ALTER TABLE \`${table}\` DROP INDEX ${uniq}`);
      }
      if (await h.columnExists(table, 'election_id')) await h.q(`ALTER TABLE \`${table}\` DROP COLUMN election_id`);
    }
    await h.q('DROP TABLE IF EXISTS elections');
  },
};
