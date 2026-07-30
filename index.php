<?php
require __DIR__ . '/includes/bootstrap.php';

$status = election_status();

/* Turnout is only shown once voting is under way. */
$totalVoters = 0;
$votedCount  = 0;
if ($status !== 'setup') {
    $totalVoters = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];
    $votedCount  = (int) $conn->query('SELECT COUNT(*) AS c FROM voters WHERE isvoted = 1')->fetch_assoc()['c'];
}
$turnout = $totalVoters > 0 ? round($votedCount / $totalVoters * 100) : 0;

$PAGE_TITLE = 'Home';
$NAV = 'public';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title">Committee election</h1>

<?php if ($status === 'open'): ?>
  <p class="page-lede">Voting is open. Bring your voter card to the desk, scan the QR code or type the access code printed on it, and cast your ballot.</p>

  <div class="panel" style="border-left:3px solid var(--violet)">
    <div class="panel__head">
      <h2>Cast your vote</h2>
      <span class="mono muted"><?= $votedCount ?> of <?= $totalVoters ?> voted · <?= $turnout ?>%</span>
    </div>
    <div class="turnout" style="margin-bottom:1.5rem">
      <div class="turnout__fill" style="width:<?= $turnout ?>%"></div>
    </div>
    <a class="btn btn--big" href="voterlogin.php">Start voting</a>
  </div>

<?php elseif ($status === 'closed'): ?>
  <p class="page-lede">Voting has closed. Thank you to everyone who took part.</p>
  <div class="panel">
    <h2 class="section-title">The ballot is closed</h2>
    <p class="muted">No further votes can be cast.
    <?php if (setting('results_public') === '1'): ?>
      The count has been published.
    <?php else: ?>
      Results will be announced by the returning officer.
    <?php endif; ?>
    </p>
    <?php if (setting('results_public') === '1'): ?>
      <div style="margin-top:1.25rem"><a class="btn" href="results.php">See the results</a></div>
    <?php endif; ?>
  </div>

<?php else: ?>
  <p class="page-lede">The election has not opened yet. This page will show the ballot once the returning officer starts voting.</p>
  <div class="panel">
    <h2 class="section-title">Voting has not started</h2>
    <p class="muted">Please come back at the announced time.</p>
  </div>
<?php endif; ?>

<p style="margin-top:2.5rem">
  <a class="btn btn--quiet" href="adminlogin.php">Returning officer sign-in</a>
</p>

<?php require __DIR__ . '/includes/footer.php'; ?>
