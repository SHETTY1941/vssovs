<?php
require __DIR__ . '/includes/bootstrap.php';

/* Results stay behind the officer's login until they are published. */
$public = setting('results_public') === '1';
if (!$public && !is_admin()) {
    flash('Results have not been published yet.', 'info');
    redirect('adminlogin.php');
}

$limit = isset($_GET['limit']) ? max(1, min(100, (int) $_GET['limit'])) : 100;

$stmt = $conn->prepare('SELECT id, voterid, name, phone, photo, votes FROM candidates ORDER BY votes DESC, name ASC LIMIT ?');
$stmt->bind_param('i', $limit);
$stmt->execute();
$rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
$stmt->close();

$totalVoters = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];
$votedCount  = (int) $conn->query('SELECT COUNT(*) AS c FROM voters WHERE isvoted = 1')->fetch_assoc()['c'];
$totalMarks  = (int) $conn->query('SELECT COUNT(*) AS c FROM ballots')->fetch_assoc()['c'];
$turnout     = $totalVoters > 0 ? round($votedCount / $totalVoters * 100) : 0;

$topVotes = $rows ? (int) $rows[0]['votes'] : 0;
$status   = election_status();
$uploads  = $CONFIG['app']['upload_dir'];

/* Rank with ties sharing a place. */
$ranks = [];
$place = 0;
$seen  = 0;
$last  = null;
foreach ($rows as $r) {
    $seen++;
    if ((int) $r['votes'] !== $last) { $place = $seen; $last = (int) $r['votes']; }
    $ranks[] = $place;
}

$PAGE_TITLE = 'Results';
$NAV = is_admin() ? 'admin' : 'public';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title"><?= $status === 'closed' ? 'Final count' : 'The count so far' ?></h1>
<p class="page-lede">
  <?php if ($status === 'open'): ?>
    Voting is still open, so these figures will keep changing. The page refreshes itself every 30 seconds.
  <?php elseif ($status === 'closed'): ?>
    Voting has closed and the count is final.
  <?php else: ?>
    The election is in setup mode.
  <?php endif; ?>
</p>

<div class="stats">
  <div class="stat">
    <div class="stat__label">Ballots cast</div>
    <div class="stat__value"><?= $votedCount ?></div>
  </div>
  <div class="stat">
    <div class="stat__label">Turnout</div>
    <div class="stat__value"><?= $turnout ?>%</div>
    <div class="turnout"><div class="turnout__fill" style="width:<?= $turnout ?>%"></div></div>
  </div>
  <div class="stat">
    <div class="stat__label">Marks counted</div>
    <div class="stat__value"><?= $totalMarks ?></div>
  </div>
  <div class="stat">
    <div class="stat__label">Did not vote</div>
    <div class="stat__value"><?= $totalVoters - $votedCount ?></div>
  </div>
</div>

<div class="panel">
  <div class="panel__head">
    <h2>Candidates by votes</h2>
    <div class="btn-row no-print">
      <?php if (is_admin()): ?>
        <button type="button" class="btn btn--quiet" onclick="downloadResultsPDF()">Download the declaration (PDF)</button>
      <?php endif; ?>
      <button type="button" class="btn btn--quiet" onclick="window.print()">Print</button>
    </div>
  </div>

  <?php if (!$rows): ?>
    <div class="empty">No candidates have been added yet.</div>
  <?php else: ?>
    <div id="resultsList">
      <?php foreach ($rows as $i => $r):
        $votes = (int) $r['votes'];
        $width = $topVotes > 0 ? round($votes / $topVotes * 100) : 0;
        $share = $totalMarks > 0 ? round($votes / $totalMarks * 100, 1) : 0;
        $lead  = ($ranks[$i] === 1 && $votes > 0);
      ?>
        <div class="result-row <?= $lead ? 'result-row--lead' : '' ?>"
             data-name="<?= e($r['name']) ?>" data-id="<?= e($r['voterid']) ?>"
             data-votes="<?= $votes ?>" data-rank="<?= $ranks[$i] ?>">
          <div class="result-rank"><?= $ranks[$i] ?></div>
          <?php if ($r['photo']): ?>
            <img class="result-photo" src="<?= e($uploads . '/' . $r['photo']) ?>" alt="">
          <?php else: ?>
            <div class="result-photo"></div>
          <?php endif; ?>
          <div>
            <div class="result-name"><?= e($r['name']) ?></div>
            <div class="result-meta"><?= e($r['voterid']) ?><?= $r['phone'] && is_admin() ? ' · ' . e($r['phone']) : '' ?></div>
            <div class="result-bar"><div class="result-bar__fill" style="width:<?= $width ?>%"></div></div>
          </div>
          <div>
            <div class="result-votes"><?= $votes ?></div>
            <div class="result-pct"><?= $share ?>%</div>
          </div>
        </div>
      <?php endforeach; ?>
    </div>

    <?php if ($topVotes > 0 && count(array_keys($ranks, 1)) > 1): ?>
      <div class="notice notice--info" style="margin:1.5rem 0 0">
        <?= count(array_keys($ranks, 1)) ?> candidates are tied at the top with <?= $topVotes ?> votes each.
      </div>
    <?php endif; ?>
  <?php endif; ?>
</div>

<?php if (is_admin()): ?>
<div class="panel no-print">
  <div class="panel__head"><h2>Show fewer rows</h2></div>
  <form method="GET" class="btn-row">
    Top
    <input type="number" name="limit" aria-label="How many candidates to show" min="1" max="100" value="<?= $limit ?>" style="max-width:100px">
    candidates
    <button type="submit" class="btn btn--quiet">Apply</button>
  </form>
</div>
<?php endif; ?>

<?php if ($status === 'open'): ?>
<script>
  /* Keep the count fresh on the officer's screen without a manual reload. */
  setTimeout(() => location.reload(), 30000);
</script>
<?php endif; ?>

<?php if (is_admin()): ?>
<script src="assets/vendor/jspdf.umd.min.js"></script>
<script src="assets/vendor/jspdf.plugin.autotable.min.js"></script>
<script>
function downloadResultsPDF() {
  if (!window.jspdf) { alert('The PDF library did not load. Check your internet connection.'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  doc.setFontSize(16);
  doc.text(<?= json_encode($CONFIG['app']['name']) ?>, 105, 16, { align: 'center' });
  doc.setFontSize(11);
  doc.text(<?= json_encode($status === 'closed' ? 'Final declaration of the count' : 'Interim count') ?>, 105, 23, { align: 'center' });
  doc.setFontSize(9);
  doc.text('Generated ' + new Date().toLocaleString(), 105, 29, { align: 'center' });

  doc.setFontSize(10);
  doc.text('Ballots cast: <?= $votedCount ?> of <?= $totalVoters ?>   ·   Turnout: <?= $turnout ?>%   ·   Marks counted: <?= $totalMarks ?>', 105, 37, { align: 'center' });

  const body = [...document.querySelectorAll('#resultsList .result-row')].map(row => ([
    row.dataset.rank,
    row.dataset.name,
    row.dataset.id,
    row.dataset.votes
  ]));

  doc.autoTable({
    head: [['Place', 'Candidate', 'Voter ID', 'Votes']],
    body,
    startY: 44,
    styles: { fontSize: 10, cellPadding: 3 },
    headStyles: { fillColor: [91, 42, 134] },
    columnStyles: { 0: { cellWidth: 20, halign: 'center' }, 3: { cellWidth: 25, halign: 'right' } }
  });

  const endY = doc.lastAutoTable.finalY + 20;
  doc.setFontSize(9);
  doc.text('Returning officer: ______________________________', 20, endY);
  doc.text('Date: ____________________', 20, endY + 12);

  doc.save('election_results.pdf');
}
</script>
<?php endif; ?>

<?php require __DIR__ . '/includes/footer.php'; ?>
