<?php
/**
 * Administrator sign-in.
 *
 * The form and the handler live in one file so that a failed attempt can
 * redisplay the form with a message, instead of bouncing through an alert().
 */
require __DIR__ . '/includes/bootstrap.php';

if (is_admin()) {
    redirect('admindashboard.php');
}

$error = '';
$limit = (int) $CONFIG['app']['login_attempt_limit'];

/* Simple throttle: too many wrong guesses and this browser waits 15 minutes. */
$attempts = $_SESSION['login_attempts'] ?? ['count' => 0, 'until' => 0];
$lockedFor = max(0, ($attempts['until'] ?? 0) - time());

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();

    if ($lockedFor > 0) {
        $error = 'Too many attempts. Try again in ' . ceil($lockedFor / 60) . ' minute(s).';
    } else {
        $username = trim($_POST['username'] ?? '');
        $password = $_POST['password'] ?? '';

        $stmt = $conn->prepare('SELECT id, name, password FROM admin WHERE name = ? LIMIT 1');
        $stmt->bind_param('s', $username);
        $stmt->execute();
        $admin = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        /* Verify even when the user is unknown, so the reply takes the same
           time either way and cannot be used to discover valid usernames. */
        $hash  = $admin['password'] ?? '$2y$10$usesomesillystringfoobar1234567890abcdefghijklmnopqrstu';
        $valid = password_verify($password, $hash) && $admin !== null;

        if ($valid) {
            session_regenerate_id(true);          // defeats session fixation
            $_SESSION['admin_logged_in'] = true;
            $_SESSION['admin_name']      = $admin['name'];
            $_SESSION['admin_id']        = (int) $admin['id'];
            unset($_SESSION['login_attempts']);

            /* Re-hash if PHP's default cost has moved on since the account was made. */
            if (password_needs_rehash($hash, PASSWORD_DEFAULT)) {
                $new  = password_hash($password, PASSWORD_DEFAULT);
                $stmt = $conn->prepare('UPDATE admin SET password = ? WHERE id = ?');
                $stmt->bind_param('si', $new, $admin['id']);
                $stmt->execute();
                $stmt->close();
            }

            redirect('admindashboard.php');
        }

        $attempts['count'] = ($attempts['count'] ?? 0) + 1;
        if ($attempts['count'] >= $limit) {
            $attempts['until'] = time() + 900;
            $attempts['count'] = 0;
            $error = 'Too many attempts. Try again in 15 minutes.';
        } else {
            $remaining = $limit - $attempts['count'];
            $error = "That username and password do not match. {$remaining} attempt(s) left.";
        }
        $_SESSION['login_attempts'] = $attempts;
    }
}

/* Has anyone run setup yet? */
$needsSetup = false;
try {
    $needsSetup = ((int) $conn->query('SELECT COUNT(*) AS c FROM admin')->fetch_assoc()['c']) === 0;
} catch (mysqli_sql_exception $e) {
    $needsSetup = true;
}

$PAGE_TITLE = 'Sign in';
$NAV = 'public';
require __DIR__ . '/includes/header.php';
?>
<div class="page--narrow" style="margin:0 auto">

  <h1 class="page-title">Returning officer sign-in</h1>
  <p class="page-lede">Voter management, candidates, cards and results.</p>

  <?php if ($needsSetup): ?>
    <div class="notice notice--info">
      No administrator exists yet. Open <a href="setup.php">setup.php</a> to create one.
    </div>
  <?php endif; ?>

  <?php if ($error): ?>
    <div class="notice notice--error"><?= e($error) ?></div>
  <?php endif; ?>

  <div class="panel">
    <form method="POST">
      <?= csrf_field() ?>
      <div class="field" style="margin-bottom:1rem">
        <label for="username">Username</label>
        <input type="text" id="username" name="username" required autofocus
               autocomplete="username" value="<?= e($_POST['username'] ?? '') ?>">
      </div>
      <div class="field" style="margin-bottom:1.5rem">
        <label for="password">Password</label>
        <input type="password" id="password" name="password" required autocomplete="current-password">
      </div>
      <button type="submit" class="btn btn--block">Sign in</button>
    </form>
  </div>

  <p style="margin-top:1.5rem"><a href="index.php">Back to the home page</a></p>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
