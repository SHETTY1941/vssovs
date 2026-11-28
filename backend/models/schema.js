'use strict';
/**
 * Table definitions, copied unchanged from setup.php / schema.sql.
 * database/schema.sql holds the same statements for manual use.
 */
const TABLES = [
  `CREATE TABLE IF NOT EXISTS admin (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(50) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      role ENUM('officer','assistant') NOT NULL DEFAULT 'officer',
      active TINYINT(1) NOT NULL DEFAULT 1,
      must_change_password TINYINT(1) NOT NULL DEFAULT 0,
      session_version INT NOT NULL DEFAULT 1,
      failed_logins INT NOT NULL DEFAULT 0,
      locked_until DATETIME NULL,
      last_login_at DATETIME NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS voters (
      id INT AUTO_INCREMENT PRIMARY KEY,
      voterid VARCHAR(30) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
      email VARCHAR(120) DEFAULT NULL,
      phone VARCHAR(20) DEFAULT NULL,
      qr_token CHAR(10) NOT NULL UNIQUE,
      name_local VARCHAR(100) DEFAULT NULL,
      isvoted TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_isvoted (isvoted)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS candidates (
      id INT AUTO_INCREMENT PRIMARY KEY,
      voterid VARCHAR(30) NOT NULL UNIQUE,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(120) DEFAULT NULL,
      phone VARCHAR(20) DEFAULT NULL,
      gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
      photo VARCHAR(255) DEFAULT NULL,
      votes INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS ballots (
      id INT AUTO_INCREMENT PRIMARY KEY,
      candidate_id INT NOT NULL,
      cast_at DATETIME NOT NULL,
      CONSTRAINT fk_ballot_candidate FOREIGN KEY (candidate_id)
          REFERENCES candidates(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS settings (
      skey VARCHAR(50) PRIMARY KEY,
      svalue VARCHAR(255) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

const DEFAULT_SETTINGS = {
  election_status: 'setup', // setup | open | closed
  votes_per_voter: '1', // 1 for a single seat, more for a panel
  results_public: '0', // 1 lets anyone read the results page
};

/** Columns added after the PHP version. Older databases get them on start-up. */
const ADDED_COLUMNS = [
  ['admin', 'role', "ENUM('officer','assistant') NOT NULL DEFAULT 'officer'"],
  ['admin', 'active', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['admin', 'must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['admin', 'session_version', 'INT NOT NULL DEFAULT 1'],
  ['admin', 'failed_logins', 'INT NOT NULL DEFAULT 0'],
  ['admin', 'locked_until', 'DATETIME NULL'],
  ['admin', 'last_login_at', 'DATETIME NULL'],
  ['voters', 'name_local', 'VARCHAR(100) DEFAULT NULL'],
];

const REQUIRED_TABLES = ['admin', 'voters', 'candidates', 'ballots', 'settings', 'elections'];

module.exports = { TABLES, DEFAULT_SETTINGS, REQUIRED_TABLES, ADDED_COLUMNS };
