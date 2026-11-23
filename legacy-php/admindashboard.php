<?php
require __DIR__ . '/includes/bootstrap.php';
require_admin();

/* ---------------------------------------------------------------- actions */

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $action = $_POST['action'] ?? '';

    if ($action === 'status') {
        $new = $_POST['election_status'] ?? '';
        if (!in_array($new, ['setup', 'open', 'closed'], true)) {
            flash('Unknown election status.', 'error');
        } else {
            $candidateCount = (int) $conn->query('SELECT COUNT(*) AS c FROM candidates')->fetch_assoc()['c'];
            $voterCount     = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];

            if ($new === 'open' && $candidateCount === 0) {
                flash('Add at least one candidate before opening the ballot.', 'error');
            } elseif ($new === 'open' && $voterCount === 0) {
                flash('The electoral roll is empty. Add voters before opening the ballot.', 'error');
            } else {
                setting_set('election_status', $new);
                flash(match ($new) {
                    'open'   => 'Voting is now open.',
                    'closed' => 'Voting is now closed.',
                    default  => 'The election is back in setup mode.',
                });
            }
        }
    }

    if ($action === 'seats') {
        $n = max(1, min(20, (int) ($_POST['votes_per_voter'] ?? 1)));
        setting_set('votes_per_voter', (string) $n);
        flash($n === 1
            ? 'Each voter now chooses one candidate.'
            : "Each voter may now choose up to {$n} candidates.");
    }

    if ($action === 'publish') {
        $on = ($_POST['results_public'] ?? '0') === '1' ? '1' : '0';
        setting_set('results_public', $on);
        flash($on === '1' ? 'Results are now public.' : 'Results are hidden from the public.');
    }

    if ($action === 'reset') {
        if (strtoupper(trim($_POST['confirm'] ?? '')) !== 'RESET') {
            flash('Type RESET in the box to clear the count.', 'error');
        } else {
            $conn->begin_transaction();
            try {
                $conn->query('DELETE FROM ballots');
                $conn->query('UPDATE candidates SET votes = 0');
                $conn->query('UPDATE voters SET isvoted = 0');
                setting_set('election_status', 'setup');
                $conn->commit();
                flash('The count is cleared and every voter can vote again.');
            } catch (mysqli_sql_exception $ex) {
                $conn->rollback();
                flash('Could not clear the count: ' . $ex->getMessage(), 'error');
            }
        }
    }

    redirect('admindashboard.php');
}

/* ------------------------------------------------------------------ stats */

$totalVoters = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];
$votedCount  = (int) $conn->query('SELECT COUNT(*) AS c FROM voters WHERE isvoted = 1')->fetch_assoc()['c'];
$candidates  = (int) $conn->query('SELECT COUNT(*) AS c FROM candidates')->fetch_assoc()['c'];
$ballots     = (int) $conn->query('SELECT COUNT(*) AS c FROM ballots')->fetch_assoc()['c'];
$turnout     = $totalVoters > 0 ? round($votedCount / $totalVoters * 100) : 0;

$status  = election_status();
$perVote = votes_per_voter();

$PAGE_TITLE = 'Dashboard';
$NAV = 'admin';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title">Dashboard</h1>
<p class="page-lede">Signed in as <strong><?= e($_SESSION['admin_name'] ?? 'admin') ?></strong>.</p>

<div class="stats">
  <div class="stat">
    <div class="stat__label">On the roll</div>
    <div class="stat__value"><?= $totalVoters ?></div>
  </div>
  <div class="stat">
    <div class="stat__label">Voted</div>
    <div class="stat__value"><?= $votedCount ?></div>
    <div class="turnout"><div class="turnout__fill" style="width:<?= $turnout ?>%"></div></div>
  </div>
  <div class="stat">
    <div class="stat__label">Turnout</div>
    <div class="stat__value"><?= $turnout ?>%</div>
  </div>
  <div class="stat">
    <div class="stat__label">Candidates</div>
    <div class="stat__value"><?= $candidates ?></div>
  </div>
  <div class="stat">
    <div class="stat__label">Marks in the box</div>
    <div class="stat__value"><?= $ballots ?></div>
  </div>
</div>

<!-- ------------------------------------------------------- election state -->
<div class="panel">
  <div class="panel__head">
    <h2>Election control</h2>
    <span class="pill pill--<?= e($status) ?>" style="color:var(--violet-deep)"><?= e(election_status_label()) ?></span>
  </div>

  <div class="btn-row" style="margin-bottom:1.5rem">
    <?php
    $buttons = [
        'setup'  => ['Return to setup', 'btn--quiet'],
        'open'   => ['Open voting', 'btn'],
        'closed' => ['Close voting', 'btn--quiet'],
    ];
    foreach ($buttons as $value => [$label, $class]):
        if ($value === $status) continue;
    ?>
      <form method="POST">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="status">
        <input type="hidden" name="election_status" value="<?= e($value) ?>">
        <button type="submit" class="btn <?= e($class) ?>"
          <?= $value === 'open' ? 'onclick="return confirm(\'Open the ballot? Voters will be able to cast votes immediately.\')"' : '' ?>
          <?= $value === 'closed' ? 'onclick="return confirm(\'Close the ballot? No further votes can be cast.\')"' : '' ?>>
          <?= e($label) ?>
        </button>
      </form>
    <?php endforeach; ?>
  </div>

  <div class="field-grid">
    <form method="POST">
      <?= csrf_field() ?>
      <input type="hidden" name="action" value="seats">
      <div class="field">
        <label for="votes_per_voter">Choices per voter</label>
        <input type="number" id="votes_per_voter" name="votes_per_voter"
               min="1" max="20" value="<?= $perVote ?>">
        <span class="hint">Set to 1 for a single seat, or higher to elect a panel.</span>
      </div>
      <button type="submit" class="btn btn--quiet" style="margin-top:.6rem">Save</button>
    </form>

    <form method="POST">
      <?= csrf_field() ?>
      <input type="hidden" name="action" value="publish">
      <div class="field">
        <label for="results_public">Public results page</label>
        <select id="results_public" name="results_public">
          <option value="0" <?= setting('results_public') === '0' ? 'selected' : '' ?>>Officers only</option>
          <option value="1" <?= setting('results_public') === '1' ? 'selected' : '' ?>>Anyone can view</option>
        </select>
        <span class="hint">Keep this on “officers only” until the count is declared.</span>
      </div>
      <button type="submit" class="btn btn--quiet" style="margin-top:.6rem">Save</button>
    </form>
  </div>
</div>

<!-- ------------------------------------------------------------ shortcuts -->
<h2 class="section-title">Run the election</h2>
<div class="cards">
  <div class="card">
    <span class="eyebrow" style="color:var(--ink-faint)">Step one</span>
    <h2>Electoral roll</h2>
    <p>Add voters one at a time or import a CSV, and issue each of them an access code.</p>
    <a href="managevoter.php" class="btn btn--quiet">Manage voters</a>
  </div>
  <div class="card">
    <span class="eyebrow" style="color:var(--ink-faint)">Step two</span>
    <h2>Candidates</h2>
    <p>Put names and photographs on the ballot paper in the order they will appear.</p>
    <a href="managecandidate.php" class="btn btn--quiet">Manage candidates</a>
  </div>
  <div class="card">
    <span class="eyebrow" style="color:var(--ink-faint)">Step three</span>
    <h2>Voter cards</h2>
    <p>Print QR cards carrying each voter’s access code, then hand them out.</p>
    <a href="generateQR.php" class="btn btn--quiet">Print cards</a>
  </div>
  <div class="card">
    <span class="eyebrow" style="color:var(--ink-faint)">Step four</span>
    <h2>The count</h2>
    <p>Watch the tally as it comes in and export the declaration as a PDF.</p>
    <a href="results.php" class="btn btn--quiet">View results</a>
  </div>
</div>

<!-- ---------------------------------------------------------------- reset -->
<h2 class="section-title">Test runs</h2>
<div class="panel" style="border-left:3px solid var(--seal)">
  <p class="muted" style="margin-top:0">
    Clearing the count deletes every ballot, sets all candidate totals to zero and marks
    every voter as not yet voted. Use it after a practice run, never during a live election.
  </p>
  <form method="POST" class="btn-row" onsubmit="return confirm('Delete every vote cast so far? This cannot be undone.')">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="reset">
    <input type="text" name="confirm" aria-label="Type RESET to confirm clearing the count" placeholder="Type RESET" style="max-width:180px" required>
    <button type="submit" class="btn btn--danger">Clear the count</button>
  </form>
</div>

<?php require __DIR__ . '/includes/footer.php'; ?>
