<?php
/**
 * Shared page top.
 * Set $PAGE_TITLE and optionally $NAV ('admin' | 'public' | 'none') before including.
 */
$PAGE_TITLE = $PAGE_TITLE ?? 'Voting';
$NAV        = $NAV        ?? 'public';
$status     = election_status();
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= e($PAGE_TITLE) ?> · <?= e($CONFIG['app']['name']) ?></title>
<link rel="stylesheet" href="assets/styles.css">
</head>
<body>

<header class="masthead">
  <div class="masthead__inner">
    <div class="masthead__id">
      <span class="eyebrow">Returning officer’s system</span>
      <a class="masthead__name" href="<?= is_admin() ? 'admindashboard.php' : 'index.php' ?>"><?= e($CONFIG['app']['name']) ?></a>
    </div>

    <div class="masthead__right">
      <span class="pill pill--<?= e($status) ?>"><?= e(election_status_label()) ?></span>
      <?php if ($NAV === 'admin'): ?>
        <a class="btn btn--ghost" href="adminlogout.php">Sign out</a>
      <?php endif; ?>
    </div>
  </div>

  <?php if ($NAV === 'admin'): ?>
    <nav class="subnav" aria-label="Admin sections">
      <?php
      $here  = basename($_SERVER['PHP_SELF']);
      $links = [
          'admindashboard.php' => 'Dashboard',
          'managevoter.php'    => 'Voters',
          'managecandidate.php'=> 'Candidates',
          'generateQR.php'     => 'Voter cards',
          'results.php'        => 'Results',
      ];
      foreach ($links as $file => $label):
          $on = ($here === $file) ? ' is-current' : '';
      ?>
        <a class="subnav__link<?= $on ?>" href="<?= e($file) ?>"><?= e($label) ?></a>
      <?php endforeach; ?>
    </nav>
  <?php endif; ?>
</header>

<main class="page">
<?= flash_render() ?>
