-- =====================================================================
-- VSSTOVS Committee Election — database schema
--
-- You do not have to run this by hand: open setup.php in a browser and
-- it creates everything below. This file is here so you can read the
-- structure, or rebuild the database from phpMyAdmin.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `online_election`
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE `online_election`;

-- ---------------------------------------------------------------------
-- Admin accounts. `password` holds a bcrypt hash, never a plain password.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `admin` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `name`       VARCHAR(50)  NOT NULL UNIQUE,
  `password`   VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- The electoral roll.
--
-- `qr_token` is the secret printed on the voter card and encoded in the
-- QR image. It — not the voter ID — is what proves identity at the desk,
-- because voter IDs are usually sequential and easy to guess.
--
-- Note there is deliberately NO "voted at" timestamp here. Storing the
-- moment a person voted, next to a ballot that also carries a timestamp,
-- would let anyone with database access match voters to their choices.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `voters` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `voterid`    VARCHAR(30)  NOT NULL UNIQUE,
  `name`       VARCHAR(100) NOT NULL,
  `gender`     ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
  `email`      VARCHAR(120) DEFAULT NULL,
  `phone`      VARCHAR(20)  DEFAULT NULL,
  `qr_token`   CHAR(10)     NOT NULL UNIQUE,
  `isvoted`    TINYINT(1)   NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_isvoted` (`isvoted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- People standing for election. `votes` is a running total kept in step
-- with the ballots table inside a transaction.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `candidates` (
  `id`         INT AUTO_INCREMENT PRIMARY KEY,
  `voterid`    VARCHAR(30)  NOT NULL UNIQUE,
  `name`       VARCHAR(100) NOT NULL,
  `email`      VARCHAR(120) DEFAULT NULL,
  `phone`      VARCHAR(20)  DEFAULT NULL,
  `gender`     ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
  `photo`      VARCHAR(255) DEFAULT NULL,
  `votes`      INT          NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- The ballot box. One row per mark made, with no link back to the voter,
-- so the count can be audited without breaking the secret ballot.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ballots` (
  `id`           INT AUTO_INCREMENT PRIMARY KEY,
  `candidate_id` INT      NOT NULL,
  `cast_at`      DATETIME NOT NULL,
  CONSTRAINT `fk_ballot_candidate`
    FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- Election controls, edited from the admin dashboard.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `settings` (
  `skey`   VARCHAR(50)  PRIMARY KEY,
  `svalue` VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `settings` (`skey`, `svalue`) VALUES
  ('election_status', 'setup'),   -- setup | open | closed
  ('votes_per_voter', '1'),       -- 1 for a single seat, more for a panel
  ('results_public',  '0');       -- 1 lets anyone read results.php
