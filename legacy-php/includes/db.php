<?php
/**
 * Database connection.
 * Included by bootstrap.php, which has already loaded $CONFIG.
 *
 * We connect to the server WITHOUT naming a database, then select it. A missing
 * database is then something setup.php can create, rather than a dead end that
 * blames your credentials.
 */

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

$DB_NAME    = $CONFIG['db']['name'];
$DB_MISSING = false;
$IS_SETUP   = basename($_SERVER['SCRIPT_NAME'] ?? '') === 'setup.php';

/** Plain page for a problem the user has to fix before anything else can run. */
function db_stop(string $heading, string $body, string $detail = ''): void
{
    $local = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
    http_response_code(503);
    echo '<!DOCTYPE html><meta charset="utf-8"><title>' . htmlspecialchars($heading) . '</title>';
    echo '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem;color:#16182b}'
       . 'h1{font-size:1.4rem}code{background:#eef1f6;padding:.15em .4em;border-radius:3px}'
       . 'pre{background:#eef1f6;padding:.8rem;border-radius:4px;overflow:auto;font-size:.85rem}'
       . 'a{color:#5b2a86}</style>';
    echo '<h1>' . htmlspecialchars($heading) . '</h1>' . $body;
    if ($local && $detail !== '') {
        echo '<pre>' . htmlspecialchars($detail, ENT_QUOTES, 'UTF-8') . '</pre>';
    }
    exit;
}

/* ---- 1. reach the server ---- */
try {
    $conn = new mysqli(
        $CONFIG['db']['host'],
        $CONFIG['db']['user'],
        $CONFIG['db']['pass']
    );
    $conn->set_charset('utf8mb4');
} catch (mysqli_sql_exception $e) {
    db_stop(
        'MySQL is not answering',
        '<p>Start MySQL, then reload this page.</p>'
        . '<p>On XAMPP, open the control panel and press <strong>Start</strong> next to MySQL. '
        . 'If MySQL is already running, check the username and password in <code>config.php</code>.</p>',
        $e->getMessage()
    );
}

/* ---- 2. select the database ---- */
try {
    if (!$conn->select_db($DB_NAME)) {
        $DB_MISSING = true;
    }
} catch (mysqli_sql_exception $e) {
    $DB_MISSING = true;
}

/* ---- 3. a missing database is only setup.php's business ---- */
if ($DB_MISSING && !$IS_SETUP) {
    db_stop(
        'Not set up yet',
        '<p>The election database has not been created.</p>'
        . '<p><a href="setup.php">Run the installer</a> to create it and register the '
        . 'returning officer. It takes one screen.</p>'
    );
}
