<?php
/**
 * Prints voter cards.
 *
 * This page is admin-only. The QR code carries each voter's secret access
 * code, so anyone who can open this page can download the credentials for
 * the entire electorate.
 */
require __DIR__ . '/includes/bootstrap.php';
require_admin();

$voterData = [];
$res = $conn->query('SELECT voterid, name, gender, qr_token, isvoted FROM voters ORDER BY name');
while ($row = $res->fetch_assoc()) {
    $voterData[] = [
        'voterid' => $row['voterid'],
        'name'    => $row['name'],
        'gender'  => $row['gender'],
        'token'   => $row['qr_token'],
        'isvoted' => (int) $row['isvoted'],
    ];
}

/* The PDF library draws with a built-in Latin-1 font. A name in Devanagari,
   Tamil, Arabic or Chinese comes out as nonsense on the printed card, so warn
   the officer here rather than after 200 cards are on the table. The QR code
   itself only ever carries the ASCII access code, so scanning still works. */
$unprintable = [];
foreach ($voterData as $v) {
    if (preg_match('/[^\x00-\xFF]/u', $v['name'])) {
        $unprintable[] = $v;
    }
}

$PAGE_TITLE = 'Voter cards';
$NAV = 'admin';
require __DIR__ . '/includes/header.php';
?>

<h1 class="page-title">Voter cards</h1>

<?php if ($unprintable): ?>
  <div class="notice notice--warn">
    <strong><?= count($unprintable) ?>
    <?= count($unprintable) === 1 ? 'name will not print correctly' : 'names will not print correctly' ?>.</strong>
    The card PDF can only draw Latin letters, so these names come out as unreadable
    symbols. The QR code and access code still work — only the printed name is affected.
    Add a Latin spelling to the roll if the card needs to be readable.
    <ul class="tight">
      <?php foreach (array_slice($unprintable, 0, 12) as $v): ?>
        <li><span class="mono"><?= e($v['voterid']) ?></span> — <?= e($v['name']) ?></li>
      <?php endforeach; ?>
      <?php if (count($unprintable) > 12): ?>
        <li><?= count($unprintable) - 12 ?> more.</li>
      <?php endif; ?>
    </ul>
  </div>
<?php endif; ?>
<p class="page-lede">Each card carries a QR code and a printed access code. That code is what lets someone vote, so treat the printed sheets like ballot papers.</p>

<?php if (!$voterData): ?>
  <div class="panel"><div class="empty">There is no one on the roll yet. <a href="managevoter.php">Add voters</a> first.</div></div>
<?php else: ?>

<div class="panel">
  <div class="panel__head">
    <h2>Print every card</h2>
    <span class="mono muted"><?= count($voterData) ?> voters</span>
  </div>

  <div class="field" style="max-width:320px">
    <label for="whichSet">Who to include</label>
    <select id="whichSet">
      <option value="all">Everyone on the roll</option>
      <option value="notvoted">Only those who have not voted</option>
    </select>
  </div>

  <div class="btn-row" style="margin-top:1.25rem">
    <button type="button" class="btn" id="bulkBtn">Download the card sheets (PDF)</button>
  </div>
  <p class="hint" style="margin-top:.75rem">Two cards per row at ID-card size. Cut along the printed borders.</p>
</div>

<div class="panel">
  <div class="panel__head"><h2>Reprint one card</h2></div>
  <div class="btn-row">
    <input type="text" id="singleVoterId" aria-label="Voter ID or name" placeholder="Voter ID or name" style="max-width:280px" list="voterList">
    <datalist id="voterList">
      <?php foreach ($voterData as $v): ?>
        <option value="<?= e($v['voterid']) ?>"><?= e($v['name']) ?></option>
      <?php endforeach; ?>
    </datalist>
    <button type="button" class="btn btn--quiet" id="singleBtn">Download one card</button>
  </div>
  <p class="hint" style="margin-top:.75rem">
    If a card is lost, issue a fresh access code from the
    <a href="managevoter.php">voters page</a> first — the old card then stops working.
  </p>
</div>

<script src="assets/vendor/jspdf.umd.min.js"></script>
<script src="assets/vendor/qrcode.min.js"></script>
<script>
const voterData = <?= json_encode($voterData, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
const ELECTION  = <?= json_encode($CONFIG['app']['name']) ?>;

const CARD_W = 85, CARD_H = 54, MARGIN = 10, GUTTER = 8;

function librariesReady() {
  if (!window.jspdf || typeof QRCode === 'undefined') {
    alert('The PDF or QR library did not load. Check the internet connection and reload.');
    return false;
  }
  return true;
}

/** Draws one ID-card-sized voter card at (x, y). */
async function drawCard(doc, voter, x, y) {
  const qr = await QRCode.toDataURL(voter.token, { margin: 0, width: 240 });

  doc.setDrawColor(150);
  doc.setLineWidth(0.2);
  doc.rect(x, y, CARD_W, CARD_H);

  // Violet header band
  doc.setFillColor(91, 42, 134);
  doc.rect(x, y, CARD_W, 8, 'F');
  doc.setTextColor(255);
  doc.setFontSize(8);
  doc.text(ELECTION.toUpperCase(), x + 4, y + 5.4);

  doc.setTextColor(20);

  // QR on the left
  const qrSize = 30;
  doc.addImage(qr, 'PNG', x + 4, y + 12, qrSize, qrSize);

  // Details on the right
  const tx = x + 4 + qrSize + 5;

  /* Fit the name to the space instead of cutting it off. Shrink first, then
     wrap onto a second line, so a long name still prints in full. Someone
     handed a card with their name chopped in half will not trust the ballot. */
  const nameSpace = CARD_W - (tx - x) - 4;
  const name = String(voter.name).trim();
  let size = 11;
  doc.setFontSize(size);
  while (size > 7 && doc.getTextWidth(name) > nameSpace) {
    size -= 0.5;
    doc.setFontSize(size);
  }
  if (doc.getTextWidth(name) > nameSpace) {
    const lines = doc.splitTextToSize(name, nameSpace).slice(0, 2);
    doc.text(lines, tx, y + 15.5, { lineHeightFactor: 1.15 });
  } else {
    doc.text(name, tx, y + 17);
  }

  doc.setFontSize(8);
  doc.setTextColor(90);
  doc.text('Voter ID  ' + voter.voterid, tx, y + 23);

  doc.setTextColor(20);
  doc.setFontSize(7);
  doc.text('ACCESS CODE', tx, y + 31);
  doc.setFontSize(13);
  doc.text(voter.token, tx, y + 37);

  doc.setFontSize(6);
  doc.setTextColor(120);
  doc.text('Scan the code at the polling desk.', x + 4, y + CARD_H - 3);
  doc.setTextColor(20);
}

document.getElementById('bulkBtn').addEventListener('click', async () => {
  if (!librariesReady()) return;

  const only = document.getElementById('whichSet').value;
  const list = only === 'notvoted' ? voterData.filter(v => !v.isvoted) : voterData;

  if (!list.length) { alert('No voters match that choice.'); return; }

  const btn = document.getElementById('bulkBtn');
  btn.disabled = true;
  btn.textContent = 'Building ' + list.length + ' cards…';

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  let x = MARGIN, y = MARGIN, col = 0;

  for (const voter of list) {
    if (y + CARD_H > 287) { doc.addPage(); x = MARGIN; y = MARGIN; col = 0; }
    await drawCard(doc, voter, x, y);

    col++;
    if (col === 2) { col = 0; x = MARGIN; y += CARD_H + GUTTER; }
    else           { x += CARD_W + GUTTER; }
  }

  doc.save('voter_cards.pdf');
  btn.disabled = false;
  btn.textContent = 'Download the card sheets (PDF)';
});

document.getElementById('singleBtn').addEventListener('click', async () => {
  if (!librariesReady()) return;

  const needle = document.getElementById('singleVoterId').value.trim().toLowerCase();
  if (!needle) { alert('Type a voter ID or name.'); return; }

  const voter = voterData.find(v =>
    v.voterid.toLowerCase() === needle || v.name.toLowerCase() === needle);

  if (!voter) { alert('No voter matches “' + needle + '”.'); return; }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  await drawCard(doc, voter, MARGIN, MARGIN);
  doc.save(voter.voterid + '_card.pdf');
});
</script>

<?php endif; ?>
<?php require __DIR__ . '/includes/footer.php'; ?>
