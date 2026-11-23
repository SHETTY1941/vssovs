<?php
/**
 * Abandons an uncast ballot. No vote is recorded and the voter can sign in
 * again with their card.
 */
require __DIR__ . '/includes/bootstrap.php';

unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']);
session_regenerate_id(true);

flash('Signed out. No vote was recorded.', 'info');
redirect('voterlogin.php');
