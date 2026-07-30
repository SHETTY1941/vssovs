<?php
/**
 * Every page starts with:  require __DIR__ . '/includes/bootstrap.php';
 */

// This system uses PHP 8 syntax. Say so plainly instead of dying with a parse error.
if (PHP_VERSION_ID < 80000) {
    http_response_code(503);
    echo '<!DOCTYPE html><meta charset="utf-8"><title>PHP is too old</title>';
    echo '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem}</style>';
    echo '<h1>This needs PHP 8.0 or newer</h1>';
    echo '<p>This server is running PHP ' . PHP_VERSION . '. Update XAMPP, or switch the '
       . 'PHP version in your hosting control panel, then reload.</p>';
    exit;
}

$configFile = __DIR__ . '/../config.php';
if (!is_file($configFile)) {
    http_response_code(503);
    echo '<!DOCTYPE html><meta charset="utf-8"><title>config.php is missing</title>';
    echo '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem}'
       . 'code{background:#eef1f6;padding:.15em .4em;border-radius:3px}</style>';
    echo '<h1>config.php is missing</h1>';
    echo '<p>This copy has no configuration file yet. Make one from the template:</p>';
    echo '<p><code>cp config.example.php config.php</code></p>';
    echo '<p>Then open <code>config.php</code> and set your database username and password.</p>';
    exit;
}
$CONFIG = require $configFile;
date_default_timezone_set($CONFIG['app']['timezone']);

// Show errors on a local machine, hide them from voters on a real server.
$IS_LOCAL = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
ini_set('display_errors', $IS_LOCAL ? '1' : '0');
error_reporting(E_ALL);

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,                        // JavaScript cannot read the cookie
        'samesite' => 'Lax',                       // blocks most cross-site form posts
        'secure'   => !empty($_SERVER['HTTPS']),
    ]);
    session_name('VSSTOVS');
    session_start();
}

require __DIR__ . '/db.php';
require __DIR__ . '/functions.php';
