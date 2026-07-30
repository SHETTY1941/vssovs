<?php
require __DIR__ . '/includes/bootstrap.php';

$status = election_status();

/* Already identified and still eligible? Go straight to the ballot. */
if (!empty($_SESSION['voterid']) && $status === 'open') {
    redirect('voterpanel.php');
}

$error       = '';
$totalVoters = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];
$votedCount  = (int) $conn->query('SELECT COUNT(*) AS c FROM voters WHERE isvoted = 1')->fetch_assoc()['c'];
$turnout     = $totalVoters > 0 ? round($votedCount / $totalVoters * 100) : 0;

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $status === 'open') {
    csrf_check();

    /* Stop someone sitting at the desk guessing codes. */
    $tries = $_SESSION['code_tries'] ?? ['count' => 0, 'until' => 0];
    if (($tries['until'] ?? 0) > time()) {
        $error = 'Too many wrong codes. Wait ' . ceil(($tries['until'] - time()) / 60) . ' minute(s), or see the officer at the desk.';
    } else {
        $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $_POST['code'] ?? ''));

        $stmt = $conn->prepare('SELECT id, voterid, name, isvoted FROM voters WHERE qr_token = ? LIMIT 1');
        $stmt->bind_param('s', $code);
        $stmt->execute();
        $voter = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if (!$voter) {
            $tries['count'] = ($tries['count'] ?? 0) + 1;
            if ($tries['count'] >= 10) {
                $tries = ['count' => 0, 'until' => time() + 600];
                $error = 'Too many wrong codes. Wait 10 minutes, or see the officer at the desk.';
            } else {
                $error = 'That access code is not on the roll. Check the code printed on your card.';
            }
            $_SESSION['code_tries'] = $tries;
        } elseif ((int) $voter['isvoted'] === 1) {
            $error = 'A vote has already been recorded for this card.';
        } else {
            unset($_SESSION['code_tries']);
            session_regenerate_id(true);
            $_SESSION['voterid']     = $voter['voterid'];
            $_SESSION['voter_row']   = (int) $voter['id'];
            $_SESSION['voter_name']  = $voter['name'];
            redirect('voterpanel.php');
        }
    }
}

$PAGE_TITLE = 'Sign in to vote';
$NAV = 'public';
require __DIR__ . '/includes/header.php';
?>
<div class="page--narrow" style="margin:0 auto">

<?php if ($status !== 'open'): ?>

  <h1 class="page-title"><?= $status === 'closed' ? 'Voting has closed' : 'Voting has not opened' ?></h1>
  <p class="page-lede">
    <?= $status === 'closed'
        ? 'The ballot box is sealed. No further votes can be cast.'
        : 'The returning officer has not opened the ballot yet. Please wait to be called.' ?>
  </p>
  <a class="btn btn--quiet" href="index.php">Back to the home page</a>

<?php else: ?>

  <h1 class="page-title">Sign in to vote</h1>
  <p class="page-lede">Scan the QR code on your voter card, or type the access code printed beneath it.</p>

  <?php if ($error): ?>
    <div class="notice notice--error"><?= e($error) ?></div>
  <?php endif; ?>

  <div class="signin">
    <form method="POST" id="codeForm">
      <?= csrf_field() ?>
      <div class="field">
        <label for="code">Access code</label>
        <input type="text" id="code" name="code" class="code-input" required autofocus
               maxlength="14" autocomplete="off" autocapitalize="characters"
               spellcheck="false" placeholder="XXXXXXXXXX">
      </div>
      <button type="submit" class="btn btn--block btn--big" style="margin-top:1.25rem">Continue</button>
    </form>

    <div class="divider">or</div>

    <button type="button" class="btn btn--quiet btn--block" id="scanBtn">Scan the QR code</button>

    <div class="scanner" id="scannerBox" hidden>
      <div id="preview"></div>
      <p class="hint" id="scanHint" style="text-align:center;margin:.75rem 0 0">Point the card at the camera.</p>
    </div>
  </div>

  <div class="panel" style="margin-top:1.5rem">
    <div class="stat__label">Turnout so far</div>
    <div class="stat__value"><?= $votedCount ?> <span class="muted" style="font-size:1rem">of <?= $totalVoters ?></span></div>
    <div class="turnout"><div class="turnout__fill" style="width:<?= $turnout ?>%"></div></div>
  </div>

  <p style="margin-top:1.5rem"><a href="index.php">Back to the home page</a></p>

  <script src="assets/vendor/html5-qrcode.min.js"></script>
  <script>
  (function () {
    const btn   = document.getElementById('scanBtn');
    const box   = document.getElementById('scannerBox');
    const hint  = document.getElementById('scanHint');
    const input = document.getElementById('code');
    const form  = document.getElementById('codeForm');
    let scanner = null;

    /* Cameras need a secure context. On a plain http:// LAN address the
       browser refuses, so say so instead of failing silently. */
    const cameraAllowed = window.isSecureContext ||
      ['localhost', '127.0.0.1'].includes(location.hostname);

    btn.addEventListener('click', async () => {
      box.hidden = false;
      btn.disabled = true;

      if (!cameraAllowed) {
        hint.textContent = 'The camera only works over https, or on localhost. Type the code instead.';
        return;
      }
      if (typeof Html5Qrcode === 'undefined') {
        hint.textContent = 'The scanner library did not load. Type the code instead.';
        return;
      }

      try {
        scanner = new Html5Qrcode('preview');
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: 240 },
          text => {
            input.value = text.trim();
            scanner.stop().then(() => form.submit()).catch(() => form.submit());
          },
          () => {}                       // ignore per-frame decode misses
        );
        hint.textContent = 'Point the card at the camera.';
      } catch (err) {
        hint.textContent = 'Could not open the camera. Type the code instead.';
        btn.disabled = false;
      }
    });
  })();
  </script>

<?php endif; ?>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
