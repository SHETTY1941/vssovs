<?php
require __DIR__ . '/includes/bootstrap.php';
require_admin();

$editing   = null;
$uploadDir = $CONFIG['app']['upload_dir'];
$locked    = election_status() !== 'setup';   // the ballot paper is fixed once voting opens

/* ================================================================ actions */

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $action = $_POST['action'] ?? '';

    if ($locked && in_array($action, ['save', 'delete'], true)) {
        flash('The ballot paper is locked because voting has started. Return to setup mode first.', 'error');
        redirect('managecandidate.php');
    }

    /* ---------------------------------------------------- add or update */
    if ($action === 'save') {
        $id      = (int) ($_POST['id'] ?? 0);
        $voterid = trim($_POST['voterid'] ?? '');
        $name    = trim($_POST['name'] ?? '');
        $email   = trim($_POST['email'] ?? '');
        $phone   = trim($_POST['phone'] ?? '');
        $gender  = $_POST['gender'] ?? 'Other';
        if (!in_array($gender, ['Male', 'Female', 'Other'], true)) $gender = 'Other';

        $problems = [];
        if ($voterid === '') $problems[] = 'The candidate’s voter ID is required.';
        if ($name === '')    $problems[] = 'The candidate’s name is required.';
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) $problems[] = 'That email address is not valid.';

        /* The candidate must be on the electoral roll. */
        if ($voterid !== '') {
            $stmt = $conn->prepare('SELECT COUNT(*) AS c FROM voters WHERE voterid = ?');
            $stmt->bind_param('s', $voterid);
            $stmt->execute();
            if ((int) $stmt->get_result()->fetch_assoc()['c'] === 0) {
                $problems[] = "No voter with ID “{$voterid}” is on the roll. Add them as a voter first.";
            }
            $stmt->close();
        }

        $photo = null;
        if (!$problems) {
            try {
                $photo = store_photo($_FILES['photo'] ?? [], $CONFIG['app']);
            } catch (RuntimeException $ex) {
                $problems[] = $ex->getMessage();
            }
        }

        if ($problems) {
            foreach ($problems as $p) flash($p, 'error');
        } else {
            try {
                if ($id > 0) {
                    if ($photo !== null) {
                        /* Remove the file the old row pointed at. */
                        $stmt = $conn->prepare('SELECT photo FROM candidates WHERE id = ?');
                        $stmt->bind_param('i', $id);
                        $stmt->execute();
                        delete_photo($stmt->get_result()->fetch_assoc()['photo'] ?? null, $CONFIG['app']);
                        $stmt->close();

                        $stmt = $conn->prepare(
                            'UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=?, photo=? WHERE id=?'
                        );
                        $stmt->bind_param('ssssssi', $voterid, $name, $email, $phone, $gender, $photo, $id);
                    } else {
                        $stmt = $conn->prepare(
                            'UPDATE candidates SET voterid=?, name=?, email=?, phone=?, gender=? WHERE id=?'
                        );
                        $stmt->bind_param('sssssi', $voterid, $name, $email, $phone, $gender, $id);
                    }
                    $stmt->execute();
                    $stmt->close();
                    flash('Candidate updated.');
                } else {
                    $stmt = $conn->prepare(
                        'INSERT INTO candidates (voterid, name, email, phone, gender, photo, votes)
                         VALUES (?, ?, ?, ?, ?, ?, 0)'
                    );
                    $stmt->bind_param('ssssss', $voterid, $name, $email, $phone, $gender, $photo);
                    $stmt->execute();
                    $stmt->close();
                    flash('Candidate added to the ballot paper.');
                }
            } catch (mysqli_sql_exception $ex) {
                delete_photo($photo, $CONFIG['app']);   // do not leave an orphan file
                flash($ex->getCode() === 1062
                    ? "Voter ID “{$voterid}” is already standing."
                    : 'Could not save the candidate: ' . $ex->getMessage(), 'error');
            }
        }
        redirect('managecandidate.php');
    }

    /* ------------------------------------------------------------ delete */
    if ($action === 'delete') {
        $id = (int) ($_POST['id'] ?? 0);

        $stmt = $conn->prepare('SELECT name, photo, votes FROM candidates WHERE id = ?');
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $cand = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if (!$cand) {
            flash('That candidate no longer exists.', 'error');
        } elseif ((int) $cand['votes'] > 0) {
            flash($cand['name'] . ' already has votes and cannot be removed.', 'error');
        } else {
            $stmt = $conn->prepare('DELETE FROM candidates WHERE id = ?');
            $stmt->bind_param('i', $id);
            $stmt->execute();
            $stmt->close();
            delete_photo($cand['photo'], $CONFIG['app']);
            flash($cand['name'] . ' removed from the ballot paper.');
        }
        redirect('managecandidate.php');
    }
}

if (isset($_GET['edit'])) {
    $stmt = $conn->prepare('SELECT * FROM candidates WHERE id = ?');
    $stmt->bind_param('i', $_GET['edit']);
    $stmt->execute();
    $editing = $stmt->get_result()->fetch_assoc();
    $stmt->close();
}

$candidates = $conn->query('SELECT * FROM candidates ORDER BY name');
$count      = $candidates->num_rows;

$PAGE_TITLE = 'Candidates';
$NAV = 'admin';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title">Ballot paper</h1>
<p class="page-lede">Candidates appear to voters in alphabetical order, each with the photograph you upload here.</p>

<?php if ($locked): ?>
  <div class="notice notice--info">
    Voting has started, so the ballot paper is locked. To change it, set the election back to
    <a href="admindashboard.php">setup mode</a> — bear in mind that any votes already cast will remain.
  </div>
<?php endif; ?>

<!-- --------------------------------------------------------- add / edit -->
<div class="panel">
  <div class="panel__head">
    <h2><?= $editing ? 'Edit ' . e($editing['name']) : 'Add a candidate' ?></h2>
    <?php if ($editing): ?><a href="managecandidate.php" class="link-btn">Cancel</a><?php endif; ?>
  </div>

  <form method="POST" enctype="multipart/form-data">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="save">
    <input type="hidden" name="id" value="<?= (int) ($editing['id'] ?? 0) ?>">

    <div class="field-grid">
      <div class="field">
        <label for="voterid">Voter ID</label>
        <input type="text" id="voterid" name="voterid" required maxlength="30"
               value="<?= e($editing['voterid'] ?? '') ?>" <?= $locked ? 'disabled' : '' ?>>
        <span class="hint">Must already be on the electoral roll.</span>
      </div>
      <div class="field">
        <label for="name">Name on the ballot</label>
        <input type="text" id="name" name="name" required maxlength="100"
               value="<?= e($editing['name'] ?? '') ?>" <?= $locked ? 'disabled' : '' ?>>
      </div>
      <div class="field">
        <label for="gender">Gender</label>
        <select id="gender" name="gender" <?= $locked ? 'disabled' : '' ?>>
          <?php foreach (['Male', 'Female', 'Other'] as $g): ?>
            <option <?= ($editing['gender'] ?? '') === $g ? 'selected' : '' ?>><?= $g ?></option>
          <?php endforeach; ?>
        </select>
      </div>
      <div class="field">
        <label for="email">Email <span class="muted">(optional)</span></label>
        <input type="email" id="email" name="email" maxlength="120"
               value="<?= e($editing['email'] ?? '') ?>" <?= $locked ? 'disabled' : '' ?>>
      </div>
      <div class="field">
        <label for="phone">Phone <span class="muted">(optional)</span></label>
        <input type="text" id="phone" name="phone" maxlength="20"
               value="<?= e($editing['phone'] ?? '') ?>" <?= $locked ? 'disabled' : '' ?>>
      </div>
      <div class="field">
        <label for="photo">Photograph</label>
        <input type="file" id="photo" name="photo" accept="image/jpeg,image/png,image/webp" <?= $locked ? 'disabled' : '' ?>>
        <span class="hint">JPG, PNG or WebP, up to 2 MB. Portrait crops look best.<?= $editing && $editing['photo'] ? ' Leave empty to keep the current photo.' : '' ?></span>
      </div>
    </div>

    <div class="btn-row" style="margin-top:1.25rem">
      <button type="submit" class="btn" <?= $locked ? 'disabled' : '' ?>>
        <?= $editing ? 'Save changes' : 'Add candidate' ?>
      </button>
    </div>
  </form>
</div>

<!-- ------------------------------------------------------------- listing -->
<h2 class="section-title"><?= $count ?> candidate<?= $count === 1 ? '' : 's' ?> standing</h2>

<div class="panel">
  <?php if ($count === 0): ?>
    <div class="empty">No one is standing yet. Add the first candidate above.</div>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data" id="candidateTable">
        <thead>
          <tr>
            <th>Photo</th>
            <th>Voter ID</th>
            <th>Name</th>
            <th>Gender</th>
            <th>Contact</th>
            <th>Votes</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
        <?php while ($row = $candidates->fetch_assoc()): ?>
          <tr>
            <td>
              <?php if ($row['photo']): ?>
                <img class="thumb" src="<?= e($uploadDir . '/' . $row['photo']) ?>" alt="<?= e($row['name']) ?>">
              <?php else: ?>
                <span class="thumb" style="display:grid;place-items:center;color:var(--ink-faint)">—</span>
              <?php endif; ?>
            </td>
            <td class="mono"><?= e($row['voterid']) ?></td>
            <td><?= e($row['name']) ?></td>
            <td><?= e($row['gender']) ?></td>
            <td class="muted">
              <?= e($row['email'] ?: '—') ?><br>
              <span class="mono"><?= e($row['phone'] ?: '') ?></span>
            </td>
            <td class="mono" style="font-size:1.05rem"><?= (int) $row['votes'] ?></td>
            <td>
              <div class="row-actions no-print">
                <a class="link-btn" href="?edit=<?= (int) $row['id'] ?>">Edit</a>
                <?php if (!$locked && (int) $row['votes'] === 0): ?>
                  <form method="POST" onsubmit="return confirm('Remove <?= e(addslashes($row['name'])) ?> from the ballot paper?')">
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

    <div class="btn-row no-print" style="margin-top:1.25rem">
      <button type="button" class="btn btn--quiet" onclick="downloadCandidatePDF()">Download candidate list (PDF)</button>
    </div>
  <?php endif; ?>
</div>

<script src="assets/vendor/jspdf.umd.min.js"></script>
<script src="assets/vendor/jspdf.plugin.autotable.min.js"></script>
<script>
function toDataURL(url) {
  return fetch(url)
    .then(r => { if (!r.ok) throw new Error('not found'); return r.blob(); })
    .then(blob => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }));
}

async function downloadCandidatePDF() {
  if (!window.jspdf) { alert('The PDF library did not load. Check your internet connection.'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  doc.setFontSize(15);
  doc.text(<?= json_encode($CONFIG['app']['name']) ?> + ' — candidates', 105, 15, { align: 'center' });

  const rows = [...document.querySelectorAll('#candidateTable tbody tr')];
  const body = await Promise.all(rows.map(async tr => {
    const c   = tr.querySelectorAll('td');
    const img = c[0].querySelector('img');
    let data = '';
    if (img) { try { data = await toDataURL(img.src); } catch (e) { data = ''; } }
    return [
      { content: '', image: data },
      c[1].innerText.trim(),
      c[2].innerText.trim(),
      c[3].innerText.trim(),
      c[4].innerText.replace(/\s+/g, ' ').trim()
    ];
  }));

  doc.autoTable({
    head: [['Photo', 'Voter ID', 'Name', 'Gender', 'Contact']],
    body,
    startY: 25,
    columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 28 }, 2: { cellWidth: 45 }, 3: { cellWidth: 22 } },
    styles: { fontSize: 9, cellPadding: 3, minCellHeight: 34, valign: 'middle' },
    headStyles: { fillColor: [91, 42, 134] },
    didDrawCell: d => {
      if (d.section === 'body' && d.column.index === 0 && d.cell.raw && d.cell.raw.image) {
        const w = 22, h = 28;
        const x = d.cell.x + (d.cell.width - w) / 2;
        const y = d.cell.y + (d.cell.height - h) / 2;
        const fmt = d.cell.raw.image.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(d.cell.raw.image, fmt, x, y, w, h);
      }
    }
  });

  doc.save('candidate_list.pdf');
}
</script>

<?php require __DIR__ . '/includes/footer.php'; ?>
