<?php
/**
 * The ballot paper. This is the page a voter actually votes on.
 */
require __DIR__ . '/includes/bootstrap.php';
require_voter();

$status = election_status();
if ($status !== 'open') {
    unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);
    flash('Voting is not open at the moment.', 'error');
    redirect('index.php');
}

/* Re-read the roll rather than trusting the session — the officer may have
   changed something since this voter signed in. */
$stmt = $conn->prepare('SELECT id, voterid, name, isvoted FROM voters WHERE voterid = ? LIMIT 1');
$stmt->bind_param('s', $_SESSION['voterid']);
$stmt->execute();
$voter = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$voter) {
    unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);
    flash('That voter is no longer on the roll. Please see the officer at the desk.', 'error');
    redirect('voterlogin.php');
}

if ((int) $voter['isvoted'] === 1) {
    unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);
    flash('A vote has already been recorded for you.', 'error');
    redirect('index.php');
}

$maxChoices = votes_per_voter();
$candidates = $conn->query('SELECT id, voterid, name, gender, photo FROM candidates ORDER BY name');
$uploadDir  = $CONFIG['app']['upload_dir'];

$PAGE_TITLE = 'Your ballot';
$NAV = 'none';
require __DIR__ . '/includes/header.php';
?>

<div class="page--ballot" style="margin:0 auto">

<?php if ($candidates->num_rows === 0): ?>
  <div class="panel">
    <div class="empty">There are no candidates on the ballot paper. Please tell the officer at the desk.</div>
  </div>
<?php else: ?>

  <form method="POST" action="castvote.php" id="ballotForm">
    <?= csrf_field() ?>

    <div class="ballot">
      <div class="ballot__head">
        <div>
          <span class="eyebrow" style="color:var(--ink-faint)">Official ballot paper</span>
          <h1><?= e($CONFIG['app']['name']) ?></h1>
        </div>
        <div class="ballot__serial">
          <?= e($voter['name']) ?><br>
          <?= e($voter['voterid']) ?>
        </div>
      </div>

      <p class="ballot__rule">
        <?php if ($maxChoices === 1): ?>
          Mark <strong>one</strong> candidate. You cannot change your ballot after casting it.
        <?php else: ?>
          Mark up to <strong><?= $maxChoices ?></strong> candidates. You cannot change your ballot after casting it.
        <?php endif; ?>
      </p>

      <?php $n = 0; while ($c = $candidates->fetch_assoc()): $n++; ?>
        <label class="ballot__row" for="c<?= (int) $c['id'] ?>">
          <input
            type="<?= $maxChoices === 1 ? 'radio' : 'checkbox' ?>"
            name="candidate<?= $maxChoices === 1 ? '' : '[]' ?>"
            id="c<?= (int) $c['id'] ?>"
            value="<?= (int) $c['id'] ?>">

          <span class="ballot__no"><?= $n ?></span>

          <?php if ($c['photo']): ?>
            <img class="ballot__photo" src="<?= e($uploadDir . '/' . $c['photo']) ?>" alt="">
          <?php else: ?>
            <span class="ballot__photo ballot__photo--none" aria-hidden="true"><?= e(initial($c["name"])) ?></span>
          <?php endif; ?>

          <span>
            <span class="ballot__name"><?= e($c['name']) ?></span>
            <span class="ballot__meta"><?= e($c['voterid']) ?></span>
          </span>

          <span class="ballot__box" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M20.3 5.7a1.6 1.6 0 0 0-2.3 0L9.4 14.3l-3.4-3.4a1.6 1.6 0 1 0-2.3 2.3l4.6 4.6a1.6 1.6 0 0 0 2.3 0l9.7-9.7a1.6 1.6 0 0 0 0-2.4z"/></svg>
          </span>
        </label>
      <?php endwhile; ?>

      <div class="ballot__foot">
        <span class="ballot__count" id="counter">
          <?= $maxChoices === 1 ? 'Nothing marked yet' : '0 of ' . $maxChoices . ' marked' ?>
        </span>
        <button type="submit" class="btn btn--big" id="castBtn" disabled>Cast my vote</button>
      </div>
    </div>
  </form>

  <p style="margin-top:1.5rem; text-align:center">
    <a href="leaveballot.php" class="link-btn">Not you? Sign out of this ballot</a>
  </p>

  <script>
  (function () {
    const max     = <?= $maxChoices ?>;
    const form    = document.getElementById('ballotForm');
    const inputs  = [...form.querySelectorAll('input[type=radio], input[type=checkbox]')];
    const counter = document.getElementById('counter');
    const castBtn = document.getElementById('castBtn');

    function marked() { return inputs.filter(i => i.checked); }

    function refresh() {
      const chosen = marked();

      /* Fallback for browsers without CSS :has() support. */
      inputs.forEach(i => i.closest('.ballot__row').classList.toggle('is-marked', i.checked));

      if (max > 1) {
        /* Stop the voter marking more than they are entitled to. */
        const full = chosen.length >= max;
        inputs.forEach(i => { i.disabled = full && !i.checked; });
        counter.textContent = chosen.length + ' of ' + max + ' marked';
      } else {
        counter.textContent = chosen.length ? 'Marked: ' + chosen[0].closest('.ballot__row').querySelector('.ballot__name').textContent : 'Nothing marked yet';
      }

      castBtn.disabled = chosen.length === 0;
    }

    inputs.forEach(i => i.addEventListener('change', refresh));
    refresh();

    form.addEventListener('submit', ev => {
      const names = marked().map(i => '• ' + i.closest('.ballot__row').querySelector('.ballot__name').textContent.trim());
      if (!names.length) { ev.preventDefault(); return; }
      const msg = 'Cast your vote for:\n\n' + names.join('\n') + '\n\nThis cannot be undone.';
      if (!confirm(msg)) { ev.preventDefault(); return; }
      castBtn.disabled = true;              // no double submit
      castBtn.textContent = 'Recording…';
    });
  })();
  </script>

<?php endif; ?>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
