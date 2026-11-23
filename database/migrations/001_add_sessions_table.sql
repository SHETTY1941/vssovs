-- 001 — the only schema change in the PHP → Node migration.
-- PHP kept sessions in files; the Express backend keeps them here.
-- The backend runs this itself at start-up (config/db.js); it is listed
-- so the change is visible and reviewable. Election tables are untouched.
CREATE TABLE IF NOT EXISTS `sessions` (
  `session_id` VARCHAR(128) NOT NULL PRIMARY KEY,
  `expires`    INT UNSIGNED NOT NULL,
  `data`       MEDIUMTEXT   NOT NULL,
  INDEX `idx_sessions_expires` (`expires`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
