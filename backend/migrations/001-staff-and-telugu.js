'use strict';
/** v2.3 columns, which used to be added ad hoc at start-up. */
const COLUMNS = [
  ['admin', 'role', "ENUM('officer','assistant') NOT NULL DEFAULT 'officer'"],
  ['admin', 'active', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['admin', 'must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['admin', 'session_version', 'INT NOT NULL DEFAULT 1'],
  ['admin', 'failed_logins', 'INT NOT NULL DEFAULT 0'],
  ['admin', 'locked_until', 'DATETIME NULL'],
  ['admin', 'last_login_at', 'DATETIME NULL'],
  ['voters', 'name_local', 'VARCHAR(100) DEFAULT NULL'],
];

module.exports = {
  version: 1,
  name: 'staff-and-telugu',
  async up(h) {
    for (const [t, c, ddl] of COLUMNS) {
      if (!(await h.columnExists(t, c))) await h.q(`ALTER TABLE \`${t}\` ADD COLUMN \`${c}\` ${ddl}`);
    }
  },
  async down(h) {
    for (const [t, c] of [...COLUMNS].reverse()) {
      if (await h.columnExists(t, c)) await h.q(`ALTER TABLE \`${t}\` DROP COLUMN \`${c}\``);
    }
  },
};
