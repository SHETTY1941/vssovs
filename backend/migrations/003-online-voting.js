'use strict';
/**
 * Online voting. Identity and eligibility (voter_accounts,
 * election_registrations) are kept apart from selections (online_ballots).
 * online_participation records only THAT an account voted in an election —
 * no time, no ballot reference — and its primary key is the one-vote rule.
 */
const TABLES = [
  ['voter_accounts', `CREATE TABLE IF NOT EXISTS voter_accounts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(100) NOT NULL,
      email VARCHAR(190) NOT NULL,
      mobile VARCHAR(20) NOT NULL,
      username VARCHAR(50) NULL,
      college_id VARCHAR(50) NULL,
      password_hash VARCHAR(255) NOT NULL,
      email_verified_at DATETIME NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      session_version INT NOT NULL DEFAULT 1,
      failed_logins INT NOT NULL DEFAULT 0,
      locked_until DATETIME NULL,
      last_login_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uniq_voter_accounts_email (email),
      UNIQUE KEY uniq_voter_accounts_username (username),
      UNIQUE KEY uniq_voter_accounts_college_id (college_id),
      UNIQUE KEY uniq_voter_accounts_mobile (mobile)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
  ['election_registrations', `CREATE TABLE IF NOT EXISTS election_registrations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      election_id INT NOT NULL,
      account_id INT NOT NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      decided_by INT NULL,
      decided_at DATETIME NULL,
      rejection_reason VARCHAR(255) NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uniq_registration (election_id, account_id),
      INDEX idx_registration_status (election_id, status),
      CONSTRAINT fk_registration_election FOREIGN KEY (election_id) REFERENCES elections(id),
      CONSTRAINT fk_registration_account FOREIGN KEY (account_id) REFERENCES voter_accounts(id),
      CONSTRAINT fk_registration_officer FOREIGN KEY (decided_by) REFERENCES admin(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
  ['online_participation', `CREATE TABLE IF NOT EXISTS online_participation (
      election_id INT NOT NULL,
      account_id INT NOT NULL,
      PRIMARY KEY (election_id, account_id),
      CONSTRAINT fk_participation_election FOREIGN KEY (election_id) REFERENCES elections(id),
      CONSTRAINT fk_participation_account FOREIGN KEY (account_id) REFERENCES voter_accounts(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
  ['online_ballots', `CREATE TABLE IF NOT EXISTS online_ballots (
      id CHAR(32) NOT NULL PRIMARY KEY,
      election_id INT NOT NULL,
      candidate_id INT NOT NULL,
      cast_date DATE NOT NULL,
      INDEX idx_online_ballots_count (election_id, candidate_id),
      CONSTRAINT fk_online_ballot_election FOREIGN KEY (election_id) REFERENCES elections(id),
      CONSTRAINT fk_online_ballot_candidate FOREIGN KEY (candidate_id) REFERENCES candidates(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
  ['account_tokens', `CREATE TABLE IF NOT EXISTS account_tokens (
      id INT AUTO_INCREMENT PRIMARY KEY,
      account_id INT NOT NULL,
      purpose ENUM('verify','reset') NOT NULL,
      token_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uniq_token_hash (token_hash),
      INDEX idx_tokens_account (account_id, purpose),
      CONSTRAINT fk_token_account FOREIGN KEY (account_id) REFERENCES voter_accounts(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
  ['audit_log', `CREATE TABLE IF NOT EXISTS audit_log (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      at DATETIME(3) NOT NULL,
      actor_type ENUM('staff','voter','system','anonymous') NOT NULL,
      actor_id INT NULL,
      action VARCHAR(64) NOT NULL,
      election_id INT NULL,
      target VARCHAR(190) NULL,
      ip VARCHAR(45) NULL,
      details TEXT NULL,
      prev_hash CHAR(64) NOT NULL,
      hash CHAR(64) NOT NULL,
      UNIQUE KEY uniq_audit_hash (hash),
      INDEX idx_audit_action (action),
      INDEX idx_audit_election (election_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`],
];

module.exports = {
  version: 3,
  name: 'online-voting',
  async up(h) {
    for (const [, ddl] of TABLES) await h.q(ddl);
  },
  async down(h) {
    for (const [name] of [...TABLES].reverse()) await h.q(`DROP TABLE IF EXISTS \`${name}\``);
  },
};
