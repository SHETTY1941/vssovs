<?php
require __DIR__ . '/includes/bootstrap.php';

$_SESSION = [];

/* Clear the cookie too — destroying the session alone leaves it in the browser. */
if (ini_get('session.use_cookies')) {
    $p = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
}

session_destroy();
redirect('index.php');
