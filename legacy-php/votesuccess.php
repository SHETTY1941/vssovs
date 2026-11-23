<?php
require __DIR__ . '/includes/bootstrap.php';

/* This page is only reachable straight after a ballot is recorded. */
if (empty($_SESSION['vote_receipt'])) {
    redirect('index.php');
}
$receipt = $_SESSION['vote_receipt'];
unset($_SESSION['vote_receipt']);

$PAGE_TITLE = 'Vote recorded';
$NAV = 'none';
require __DIR__ . '/includes/header.php';
?>
<div class="page--narrow" style="margin:0 auto">
  <div class="receipt">
    <div class="receipt__mark">
      <svg viewBox="0 0 24 24"><path d="M20.3 5.7a1.6 1.6 0 0 0-2.3 0L9.4 14.3l-3.4-3.4a1.6 1.6 0 1 0-2.3 2.3l4.6 4.6a1.6 1.6 0 0 0 2.3 0l9.7-9.7a1.6 1.6 0 0 0 0-2.4z"/></svg>
    </div>

    <h1>Your vote is in the box</h1>
    <p>
      <?= $receipt['marks'] === 1 ? 'One mark was' : $receipt['marks'] . ' marks were' ?>
      recorded<?= $receipt['name'] ? ', ' . e($receipt['name']) : '' ?>. Your ballot is stored without
      your name attached to it, so no one can see how you voted.
    </p>
    <a class="btn" href="index.php">Finish</a>
  </div>

  <p class="muted" style="text-align:center;margin-top:1.5rem;font-size:.9rem">
    Please hand the device back to the officer at the desk.
  </p>
</div>

<script>
/* Send the device back to a clean screen for the next voter. */
setTimeout(() => { window.location.href = 'index.php'; }, 20000);
</script>

<?php require __DIR__ . '/includes/footer.php'; ?>
