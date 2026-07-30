<?php
/**
 * Records a ballot.
 *
 * Everything happens inside one transaction with the voter's row locked, so
 * two tabs, a double tap or a refresh cannot produce two ballots.
 */
require __DIR__ . '/includes/bootstrap.php';
require_voter();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    redirect('voterpanel.php');
}
csrf_check();

if (election_status() !== 'open') {
    flash('Voting closed before your ballot could be recorded. Please see the officer at the desk.', 'error');
    redirect('index.php');
}

/* ------------------------------------------------- what did they choose? */

$maxChoices = votes_per_voter();
$raw        = $_POST['candidate'] ?? [];
$chosen     = array_values(array_unique(array_map('intval', (array) $raw)));
$chosen     = array_filter($chosen, fn($id) => $id > 0);

if (count($chosen) === 0) {
    flash('No candidate was marked, so nothing was recorded. Please mark your ballot.', 'error');
    redirect('voterpanel.php');
}
if (count($chosen) > $maxChoices) {
    flash('That is more candidates than you may choose. Nothing was recorded.', 'error');
    redirect('voterpanel.php');
}

/* --------------------------------------------------------- record it */

$voterid = $_SESSION['voterid'];
$conn->begin_transaction();

try {
    /* Lock this voter's row for the rest of the transaction. A second
       request has to wait here, and will then see isvoted = 1. */
    $stmt = $conn->prepare('SELECT id, isvoted FROM voters WHERE voterid = ? FOR UPDATE');
    $stmt->bind_param('s', $voterid);
    $stmt->execute();
    $voter = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$voter) {
        throw new RuntimeException('You are no longer on the electoral roll. Please see the officer at the desk.');
    }
    if ((int) $voter['isvoted'] === 1) {
        throw new RuntimeException('A vote has already been recorded for you.');
    }

    /* Confirm every marked candidate really is standing. */
    $placeholders = implode(',', array_fill(0, count($chosen), '?'));
    $types        = str_repeat('i', count($chosen));
    $stmt = $conn->prepare("SELECT id FROM candidates WHERE id IN ($placeholders)");
    $stmt->bind_param($types, ...$chosen);
    $stmt->execute();
    $valid = [];
    $res   = $stmt->get_result();
    while ($row = $res->fetch_assoc()) {
        $valid[] = (int) $row['id'];
    }
    $stmt->close();

    if (count($valid) !== count($chosen)) {
        throw new RuntimeException('One of the candidates you marked is no longer standing. Nothing was recorded.');
    }

    /* Drop a ballot in the box for each mark, and bump the running total.
       The ballot carries no reference to the voter. */
    $now      = date('Y-m-d H:i:s');
    $insert   = $conn->prepare('INSERT INTO ballots (candidate_id, cast_at) VALUES (?, ?)');
    $increment= $conn->prepare('UPDATE candidates SET votes = votes + 1 WHERE id = ?');

    foreach ($valid as $candidateId) {
        $insert->bind_param('is', $candidateId, $now);
        $insert->execute();
        $increment->bind_param('i', $candidateId);
        $increment->execute();
    }
    $insert->close();
    $increment->close();

    /* Mark the register. */
    $stmt = $conn->prepare('UPDATE voters SET isvoted = 1 WHERE id = ?');
    $stmt->bind_param('i', $voter['id']);
    $stmt->execute();
    $stmt->close();

    $conn->commit();

} catch (RuntimeException $ex) {
    $conn->rollback();
    unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);
    flash($ex->getMessage(), 'error');
    redirect('index.php');

} catch (mysqli_sql_exception $ex) {
    $conn->rollback();
    flash('Your ballot could not be recorded. Nothing was saved — please try again or see the officer at the desk.', 'error');
    redirect('voterpanel.php');
}

/* -------------------------------------------------------------- done */

$name = $_SESSION['voter_name'] ?? '';
unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);

session_regenerate_id(true);           // the next person at this device starts clean
$_SESSION['vote_receipt'] = ['name' => $name, 'marks' => count($valid)];

redirect('votesuccess.php');
