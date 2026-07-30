<?php
require __DIR__ . '/includes/bootstrap.php';
require_admin();

$editing = null;   // voter row being edited, if any

/* ================================================================ actions */

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $action = $_POST['action'] ?? '';

    /* ---------------------------------------------------- add or update */
    if ($action === 'save') {
        $id      = (int) ($_POST['id'] ?? 0);
        $voterid = trim($_POST['voterid'] ?? '');
        $name    = trim($_POST['name'] ?? '');
        $gender  = $_POST['gender'] ?? 'Other';
        $email   = trim($_POST['email'] ?? '');
        $phone   = trim($_POST['phone'] ?? '');

        $problems = [];
        if ($voterid === '' || strlen($voterid) > 30) $problems[] = 'Voter ID is required (max 30 characters).';
        if ($name === '')                             $problems[] = 'Name is required.';
        if (!in_array($gender, ['Male', 'Female', 'Other'], true)) $gender = 'Other';
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) $problems[] = 'That email address is not valid.';

        if ($problems) {
            foreach ($problems as $p) flash($p, 'error');
        } else {
            try {
                if ($id > 0) {
                    $stmt = $conn->prepare(
                        'UPDATE voters SET voterid = ?, name = ?, gender = ?, email = ?, phone = ? WHERE id = ?'
                    );
                    $stmt->bind_param('sssssi', $voterid, $name, $gender, $email, $phone, $id);
                    $stmt->execute();
                    $stmt->close();
                    flash('Voter updated.');
                } else {
                    $token = random_code(10);
                    $stmt  = $conn->prepare(
                        'INSERT INTO voters (voterid, name, gender, email, phone, qr_token, isvoted)
                         VALUES (?, ?, ?, ?, ?, ?, 0)'
                    );
                    $stmt->bind_param('ssssss', $voterid, $name, $gender, $email, $phone, $token);
                    $stmt->execute();
                    $stmt->close();
                    flash('Voter added. Access code: ' . $token);
                }
            } catch (mysqli_sql_exception $ex) {
                flash($ex->getCode() === 1062
                    ? "Voter ID “{$voterid}” is already on the roll."
                    : 'Could not save the voter: ' . $ex->getMessage(), 'error');
            }
        }
        redirect('managevoter.php' . (isset($_POST['q']) && $_POST['q'] !== '' ? '?q=' . urlencode($_POST['q']) : ''));
    }

    /* ------------------------------------------------------------ delete */
    if ($action === 'delete') {
        $id = (int) ($_POST['id'] ?? 0);

        $stmt = $conn->prepare('SELECT name, isvoted FROM voters WHERE id = ?');
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $voter = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if (!$voter) {
            flash('That voter no longer exists.', 'error');
        } elseif ((int) $voter['isvoted'] === 1) {
            /* Their ballot is in the box and cannot be traced back to them,
               so removing the voter would leave more ballots than voters. */
            flash($voter['name'] . ' has already voted and cannot be removed from the roll.', 'error');
        } else {
            $stmt = $conn->prepare('DELETE FROM voters WHERE id = ?');
            $stmt->bind_param('i', $id);
            $stmt->execute();
            $stmt->close();
            flash('Voter removed from the roll.');
        }
        redirect('managevoter.php');
    }

    /* ------------------------------------------------- new access code */
    if ($action === 'recode') {
        $id    = (int) ($_POST['id'] ?? 0);
        $token = random_code(10);
        $stmt  = $conn->prepare('UPDATE voters SET qr_token = ? WHERE id = ?');
        $stmt->bind_param('si', $token, $id);
        $stmt->execute();
        $stmt->close();
        flash('New access code issued: ' . $token . '. Reprint that voter’s card.');
        redirect('managevoter.php');
    }

    /* ------------------------------------------------------- CSV import */
    if ($action === 'import') {
        if (($_FILES['csv']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            flash('Choose a CSV file to import.', 'error');
            redirect('managevoter.php');
        }

        $handle  = fopen($_FILES['csv']['tmp_name'], 'r');
        $added   = 0;
        $skipped = 0;
        $line    = 0;

        $stmt = $conn->prepare(
            'INSERT INTO voters (voterid, name, gender, email, phone, qr_token, isvoted)
             VALUES (?, ?, ?, ?, ?, ?, 0)'
        );

        while (($row = fgetcsv($handle, 0, ',', '"', '\\')) !== false) {
            $line++;

            /* Excel writes a UTF-8 byte-order mark before the first character.
               Without stripping it the header no longer reads as "voterid",
               and the header line gets imported as if it were a person. */
            if ($line === 1 && isset($row[0])) {
                $row[0] = preg_replace('/^\xEF\xBB\xBF/', '', $row[0]);
            }

            /* Skip the header whichever way it is spelled. */
            if ($line === 1) {
                $first = strtolower(trim($row[0] ?? ''));
                if (in_array($first, ['voterid', 'voter id', 'voter_id', 'id'], true)) {
                    continue;
                }
            }

            /* A blank line between rows is not a person. */
            if (count(array_filter(array_map('trim', $row), 'strlen')) === 0) {
                continue;
            }

            $voterid = trim($row[0] ?? '');
            $name    = trim($row[1] ?? '');
            if ($voterid === '' || $name === '') { $skipped++; continue; }

            $gender = ucfirst(strtolower(trim($row[2] ?? 'Other')));
            if (!in_array($gender, ['Male', 'Female', 'Other'], true)) $gender = 'Other';
            $email = trim($row[3] ?? '');
            $phone = trim($row[4] ?? '');
            $token = random_code(10);

            try {
                $stmt->bind_param('ssssss', $voterid, $name, $gender, $email, $phone, $token);
                $stmt->execute();
                $added++;
            } catch (mysqli_sql_exception $ex) {
                $skipped++;                                 // duplicate ID
            }
        }
        $stmt->close();
        fclose($handle);

        flash("Imported {$added} voter(s)." . ($skipped ? " Skipped {$skipped} row(s) — blank or duplicate voter ID." : ''));
        redirect('managevoter.php');
    }
}

/* Load a voter into the form when ?edit= is present. */
if (isset($_GET['edit'])) {
    $stmt = $conn->prepare('SELECT * FROM voters WHERE id = ?');
    $stmt->bind_param('i', $_GET['edit']);
    $stmt->execute();
    $editing = $stmt->get_result()->fetch_assoc();
    $stmt->close();
}

/* ============================================================ the listing */

$q       = trim($_GET['q'] ?? '');
$perPage = 50;
$page    = max(1, (int) ($_GET['page'] ?? 1));
$offset  = ($page - 1) * $perPage;

if ($q !== '') {
    $like = '%' . $q . '%';
    $stmt = $conn->prepare('SELECT COUNT(*) AS c FROM voters WHERE voterid LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ?');
    $stmt->bind_param('ssss', $like, $like, $like, $like);
    $stmt->execute();
    $total = (int) $stmt->get_result()->fetch_assoc()['c'];
    $stmt->close();

    $stmt = $conn->prepare(
        'SELECT * FROM voters
         WHERE voterid LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ?
         ORDER BY name LIMIT ? OFFSET ?'
    );
    $stmt->bind_param('ssssii', $like, $like, $like, $like, $perPage, $offset);
} else {
    $total = (int) $conn->query('SELECT COUNT(*) AS c FROM voters')->fetch_assoc()['c'];
    $stmt  = $conn->prepare('SELECT * FROM voters ORDER BY name LIMIT ? OFFSET ?');
    $stmt->bind_param('ii', $perPage, $offset);
}
$stmt->execute();
$voters = $stmt->get_result();
$pages  = max(1, (int) ceil($total / $perPage));

$PAGE_TITLE = 'Voters';
$NAV = 'admin';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title">Electoral roll</h1>
<p class="page-lede">Everyone listed here may vote once. Each voter gets an access code, which is what their QR card carries.</p>

<!-- --------------------------------------------------------- add / edit -->
<div class="panel">
  <div class="panel__head">
    <h2><?= $editing ? 'Edit ' . e($editing['name']) : 'Add a voter' ?></h2>
    <?php if ($editing): ?><a href="managevoter.php" class="link-btn">Cancel</a><?php endif; ?>
  </div>

  <form method="POST">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="save">
    <input type="hidden" name="id" value="<?= (int) ($editing['id'] ?? 0) ?>">
    <input type="hidden" name="q" value="<?= e($q) ?>">

    <div class="field-grid">
      <div class="field">
        <label for="voterid">Voter ID</label>
        <input type="text" id="voterid" name="voterid" required maxlength="30"
               value="<?= e($editing['voterid'] ?? '') ?>">
      </div>
      <div class="field">
        <label for="name">Full name</label>
        <input type="text" id="name" name="name" required maxlength="100"
               value="<?= e($editing['name'] ?? '') ?>">
      </div>
      <div class="field">
        <label for="gender">Gender</label>
        <select id="gender" name="gender">
          <?php foreach (['Male', 'Female', 'Other'] as $g): ?>
            <option <?= ($editing['gender'] ?? '') === $g ? 'selected' : '' ?>><?= $g ?></option>
          <?php endforeach; ?>
        </select>
      </div>
      <div class="field">
        <label for="email">Email <span class="muted">(optional)</span></label>
        <input type="email" id="email" name="email" maxlength="120"
               value="<?= e($editing['email'] ?? '') ?>">
      </div>
      <div class="field">
        <label for="phone">Phone <span class="muted">(optional)</span></label>
        <input type="text" id="phone" name="phone" maxlength="20"
               value="<?= e($editing['phone'] ?? '') ?>">
      </div>
    </div>

    <div class="btn-row" style="margin-top:1.25rem">
      <button type="submit" class="btn"><?= $editing ? 'Save changes' : 'Add voter' ?></button>
    </div>
  </form>
</div>

<!-- ------------------------------------------------------------- import -->
<div class="panel">
  <div class="panel__head"><h2>Import a list</h2></div>
  <form method="POST" enctype="multipart/form-data" class="btn-row">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="import">
    <input type="file" name="csv" aria-label="CSV file to import" accept=".csv,text/csv" required style="max-width:320px">
    <button type="submit" class="btn btn--quiet">Import CSV</button>
  </form>
  <p class="hint" style="margin-top:.75rem">
    Five columns, in this order: <code class="mono">voterid, name, gender, email, phone</code>.
    A header row is ignored. Duplicate voter IDs are skipped. Access codes are generated automatically.
  </p>
</div>

<!-- ------------------------------------------------------------- listing -->
<h2 class="section-title">
  <?= $total ?> voter<?= $total === 1 ? '' : 's' ?><?= $q !== '' ? ' matching “' . e($q) . '”' : '' ?>
</h2>

<div class="panel">
  <div class="panel__head">
    <form method="GET" class="btn-row">
      <input type="text" name="q" value="<?= e($q) ?>" aria-label="Search the roll" placeholder="Search name, ID, email or phone" style="max-width:280px">
      <button type="submit" class="btn btn--quiet">Search</button>
      <?php if ($q !== ''): ?><a href="managevoter.php" class="link-btn">Clear</a><?php endif; ?>
    </form>
    <button type="button" class="btn btn--quiet no-print" onclick="downloadRollPDF()">Download roll (PDF)</button>
  </div>

  <?php if ($voters->num_rows === 0): ?>
    <div class="empty">
      <?= $q !== '' ? 'No voter matches that search.' : 'The roll is empty. Add a voter above, or import a CSV.' ?>
    </div>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data" id="voterTable">
        <thead>
          <tr>
            <th>Voter ID</th>
            <th>Name</th>
            <th>Gender</th>
            <th>Contact</th>
            <th>Access code</th>
            <th>Voted</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
        <?php while ($row = $voters->fetch_assoc()): ?>
          <tr>
            <td class="mono"><?= e($row['voterid']) ?></td>
            <td><?= e($row['name']) ?></td>
            <td><?= e($row['gender']) ?></td>
            <td class="muted">
              <?= e($row['email'] ?: '—') ?><br>
              <span class="mono"><?= e($row['phone'] ?: '') ?></span>
            </td>
            <td class="mono"><?= e($row['qr_token']) ?></td>
            <td>
              <span class="badge badge--<?= $row['isvoted'] ? 'yes' : 'no' ?>">
                <?= $row['isvoted'] ? 'YES' : 'NO' ?>
              </span>
            </td>
            <td>
              <div class="row-actions no-print">
                <a class="link-btn" href="?edit=<?= (int) $row['id'] ?><?= $q !== '' ? '&q=' . urlencode($q) : '' ?>">Edit</a>

                <form method="POST" onsubmit="return confirm('Issue a new access code? The old card stops working.')">
                  <?= csrf_field() ?>
                  <input type="hidden" name="action" value="recode">
                  <input type="hidden" name="id" value="<?= (int) $row['id'] ?>">
                  <button type="submit" class="link-btn">New code</button>
                </form>

                <?php if (!$row['isvoted']): ?>
                  <form method="POST" onsubmit="return confirm('Remove <?= e(addslashes($row['name'])) ?> from the roll?')">
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="delete">
                    <input type="hidden" name="id" value="<?= (int) $row['id'] ?>">
                    <button type="submit" class="link-btn link-btn--danger">Remove</button>
                  </form>
                <?php endif; ?>
              </div>
            </td>
          </tr>
        <?php endwhile; ?>
        </tbody>
      </table>
    </div>

    <?php if ($pages > 1): ?>
      <div class="btn-row" style="margin-top:1.25rem; justify-content:center">
        <?php for ($p = 1; $p <= $pages; $p++): ?>
          <a class="btn <?= $p === $page ? '' : 'btn--quiet' ?>"
             href="?page=<?= $p ?><?= $q !== '' ? '&q=' . urlencode($q) : '' ?>"><?= $p ?></a>
        <?php endfor; ?>
      </div>
    <?php endif; ?>
  <?php endif; ?>
</div>

<script src="assets/vendor/jspdf.umd.min.js"></script>
<script src="assets/vendor/jspdf.plugin.autotable.min.js"></script>
<script>
/* Prints the marked register: who is on the roll and who has voted. */
function downloadRollPDF() {
  if (!window.jspdf) { alert('The PDF library did not load. Check your internet connection.'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  doc.setFontSize(15);
  doc.text(<?= json_encode($CONFIG['app']['name']) ?> + ' — electoral roll', 105, 15, { align: 'center' });
  doc.setFontSize(9);
  doc.text(new Date().toLocaleString(), 105, 21, { align: 'center' });

  const table = document.getElementById('voterTable');
  if (!table) { alert('Nothing to print.'); return; }

  const body = [...table.querySelectorAll('tbody tr')].map(tr => {
    const c = tr.querySelectorAll('td');
    return [
      c[0].innerText.trim(),
      c[1].innerText.trim(),
      c[2].innerText.trim(),
      c[3].innerText.replace(/\s+/g, ' ').trim(),
      c[5].innerText.trim()
    ];
  });

  doc.autoTable({
    head: [['Voter ID', 'Name', 'Gender', 'Contact', 'Voted']],
    body,
    startY: 27,
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [91, 42, 134] }
  });

  doc.save('electoral_roll.pdf');
}
</script>

<?php require __DIR__ . '/includes/footer.php'; ?>
