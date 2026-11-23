<?php
/**
 * First-run setup. Creates the tables, upgrades an older database, and
 * registers the first administrator.
 *
 * Delete this file once the election is configured.
 */
require __DIR__ . '/includes/bootstrap.php';

$done   = [];
$errors = [];

/* Is there already an administrator? If so this page is locked. */
$adminExists = false;
try {
    $res = $conn->query('SELECT COUNT(*) AS c FROM admin');
    $adminExists = ((int) $res->fetch_assoc()['c']) > 0;
} catch (mysqli_sql_exception $e) {
    $adminExists = false; // table not created yet
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && !$adminExists) {
    csrf_check();

    $username = trim($_POST['username'] ?? '');
    $password = $_POST['password'] ?? '';
    $confirm  = $_POST['confirm']  ?? '';

    if ($username === '' || strlen($username) > 50) {
        $errors[] = 'Choose a username of 1–50 characters.';
    }
    if (strlen($password) < 8) {
        $errors[] = 'The password needs at least 8 characters.';
    }
    if ($password !== $confirm) {
        $errors[] = 'The two passwords do not match.';
    }

    if (!$errors) {
        try {
            /* ---------- the database itself ---------- */
            if (!empty($DB_MISSING)) {
                if (!preg_match('/^[A-Za-z0-9_]+$/', $DB_NAME)) {
                    throw new RuntimeException('The database name in config.php may only contain letters, numbers and underscores.');
                }
                $conn->query("CREATE DATABASE IF NOT EXISTS `$DB_NAME`
                              DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                $conn->select_db($DB_NAME);
                $done[] = "Database `$DB_NAME` created.";
            }

            /* ---------- tables ---------- */
            $conn->query("CREATE TABLE IF NOT EXISTS admin (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(50) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $conn->query("CREATE TABLE IF NOT EXISTS voters (
                id INT AUTO_INCREMENT PRIMARY KEY,
                voterid VARCHAR(30) NOT NULL UNIQUE,
                name VARCHAR(100) NOT NULL,
                gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
                email VARCHAR(120) DEFAULT NULL,
                phone VARCHAR(20) DEFAULT NULL,
                qr_token CHAR(10) NOT NULL UNIQUE,
                isvoted TINYINT(1) NOT NULL DEFAULT 0,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_isvoted (isvoted)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $conn->query("CREATE TABLE IF NOT EXISTS candidates (
                id INT AUTO_INCREMENT PRIMARY KEY,
                voterid VARCHAR(30) NOT NULL UNIQUE,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(120) DEFAULT NULL,
                phone VARCHAR(20) DEFAULT NULL,
                gender ENUM('Male','Female','Other') NOT NULL DEFAULT 'Other',
                photo VARCHAR(255) DEFAULT NULL,
                votes INT NOT NULL DEFAULT 0,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $conn->query("CREATE TABLE IF NOT EXISTS ballots (
                id INT AUTO_INCREMENT PRIMARY KEY,
                candidate_id INT NOT NULL,
                cast_at DATETIME NOT NULL,
                CONSTRAINT fk_ballot_candidate FOREIGN KEY (candidate_id)
                    REFERENCES candidates(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $conn->query("CREATE TABLE IF NOT EXISTS settings (
                skey VARCHAR(50) PRIMARY KEY,
                svalue VARCHAR(255) NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $done[] = 'Tables created.';

            /* ---------- upgrade an existing database ---------- */
            $cols = [];
            $res  = $conn->query('SHOW COLUMNS FROM voters');
            while ($row = $res->fetch_assoc()) {
                $cols[] = $row['Field'];
            }
            if (!in_array('qr_token', $cols, true)) {
                $conn->query('ALTER TABLE voters ADD COLUMN qr_token CHAR(10) NULL AFTER phone');
                $done[] = 'Added the qr_token column to your existing voters table.';
            }

            /* Give every voter without one a unique access code. */
            $filled = 0;
            $res = $conn->query("SELECT id FROM voters WHERE qr_token IS NULL OR qr_token = ''");
            $ids = [];
            while ($row = $res->fetch_assoc()) {
                $ids[] = (int) $row['id'];
            }
            $upd = $conn->prepare('UPDATE voters SET qr_token = ? WHERE id = ?');
            foreach ($ids as $id) {
                for ($try = 0; $try < 20; $try++) {
                    $token = random_code(10);
                    try {
                        $upd->bind_param('si', $token, $id);
                        $upd->execute();
                        $filled++;
                        break;
                    } catch (RuntimeException $e) {
            $errors[] = $e->getMessage();
        } catch (mysqli_sql_exception $e) {
                        continue; // astronomically unlikely collision — try again
                    }
                }
            }
            $upd->close();
            if ($filled) {
                $done[] = "Issued access codes to {$filled} existing voter(s).";
            }

            /* Make the column unique now that it is populated. */
            try {
                $conn->query('ALTER TABLE voters MODIFY qr_token CHAR(10) NOT NULL');
                $conn->query('ALTER TABLE voters ADD UNIQUE KEY uniq_qr_token (qr_token)');
            } catch (mysqli_sql_exception $e) {
                // already unique — fine
            }

            /* ---------- defaults ---------- */
            foreach ([
                'election_status' => 'setup',
                'votes_per_voter' => '1',
                'results_public'  => '0',
            ] as $k => $v) {
                $stmt = $conn->prepare('INSERT IGNORE INTO settings (skey, svalue) VALUES (?, ?)');
                $stmt->bind_param('ss', $k, $v);
                $stmt->execute();
                $stmt->close();
            }

            /* ---------- the administrator ---------- */
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $conn->prepare('INSERT INTO admin (name, password) VALUES (?, ?)');
            $stmt->bind_param('ss', $username, $hash);
            $stmt->execute();
            $stmt->close();

            $done[] = 'Administrator "' . $username . '" created.';
            $adminExists = true;

        } catch (mysqli_sql_exception $e) {
            $errors[] = 'Database error: ' . $e->getMessage();
        }
    }
}

$PAGE_TITLE = 'Setup';
$NAV = 'none';
require __DIR__ . '/includes/header.php';
?>
<div class="page--narrow" style="margin:0 auto">

  <h1 class="page-title">Set up the election system</h1>
  <p class="page-lede">This page prepares the database and creates the first administrator account. It runs once.</p>

  <?php foreach ($errors as $err): ?>
    <div class="notice notice--error"><?= e($err) ?></div>
  <?php endforeach; ?>

  <?php foreach ($done as $msg): ?>
    <div class="notice notice--ok"><?= e($msg) ?></div>
  <?php endforeach; ?>

  <?php if ($adminExists): ?>
    <div class="panel">
      <h2 class="section-title">Setup is finished</h2>
      <p>An administrator already exists, so this page is now locked.</p>
      <p class="notice notice--info" style="margin-top:1rem">
        Delete <code>setup.php</code> from the server before the election.
      </p>
      <a class="btn" href="adminlogin.php">Go to admin sign-in</a>
    </div>
  <?php else: ?>
    <div class="panel">
      <form method="POST">
        <?= csrf_field() ?>
        <div class="field" style="margin-bottom:1rem">
          <label for="username">Administrator username</label>
          <input type="text" id="username" name="username" required autofocus
                 value="<?= e($_POST['username'] ?? '') ?>">
        </div>
        <div class="field" style="margin-bottom:1rem">
          <label for="password">Password</label>
          <input type="password" id="password" name="password" required minlength="8">
          <span class="hint">At least 8 characters. It is stored as a bcrypt hash.</span>
        </div>
        <div class="field" style="margin-bottom:1.5rem">
          <label for="confirm">Repeat the password</label>
          <input type="password" id="confirm" name="confirm" required minlength="8">
        </div>
        <button type="submit" class="btn btn--block">Create the database and admin</button>
      </form>
    </div>
  <?php endif; ?>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
