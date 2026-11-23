<?php
/**
 * Shared helpers used by every page.
 */

/** Escape a value for safe printing inside HTML. Use this on ALL output. */
function e($value): string
{
    return htmlspecialchars((string)($value ?? ''), ENT_QUOTES, 'UTF-8');
}

/** First letter of a name, used when a candidate has no photograph.
 *  Works whether or not the mbstring extension is installed. */
function initial(string $name): string
{
    $name = trim($name);
    if ($name === '') {
        return '?';
    }
    return function_exists('mb_substr') ? mb_substr($name, 0, 1) : substr($name, 0, 1);
}

/** Send the browser somewhere else and stop. */
function redirect(string $path)
{
    header('Location: ' . $path);
    exit;
}

/** A URL-safe random string, used for QR access codes and photo filenames. */
function random_code(int $length = 10): string
{
    $alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O/1/I — easier to read aloud
    $out = '';
    for ($i = 0; $i < $length; $i++) {
        $out .= $alphabet[random_int(0, strlen($alphabet) - 1)];
    }
    return $out;
}

/* ------------------------------------------------------------------ *
 * CSRF protection
 * ------------------------------------------------------------------ */

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

/** Drop this inside every <form method="POST">. */
function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . e(csrf_token()) . '">';
}

/** Call at the top of every POST handler. Stops the request if the token is bad. */
function csrf_check(): void
{
    $sent = $_POST['csrf'] ?? '';
    if (!is_string($sent) || !hash_equals($_SESSION['csrf'] ?? '', $sent)) {
        http_response_code(419);
        exit('This form expired. Go back, reload the page and try again.');
    }
}

/* ------------------------------------------------------------------ *
 * Access control
 * ------------------------------------------------------------------ */

function is_admin(): bool
{
    return !empty($_SESSION['admin_logged_in']);
}

/** Put this on the first line of every admin-only page. */
function require_admin(): void
{
    if (!is_admin()) {
        redirect('adminlogin.php');
    }
}

/** Put this on the first line of every voter-only page. */
function require_voter(): void
{
    if (empty($_SESSION['voterid'])) {
        redirect('voterlogin.php');
    }
}

/* ------------------------------------------------------------------ *
 * Election settings (stored in the `settings` table)
 * ------------------------------------------------------------------ */

function setting(string $key, string $default = ''): string
{
    global $conn;
    static $cache = null;

    if ($cache === null) {
        $cache = [];
        try {
            $res = $conn->query('SELECT skey, svalue FROM settings');
            while ($row = $res->fetch_assoc()) {
                $cache[$row['skey']] = $row['svalue'];
            }
        } catch (mysqli_sql_exception $e) {
            $cache = null;                    // don't cache a failure
            if ((int) $e->getCode() === 1146) {
                return $default;              // table not created yet — setup.php hasn't run
            }
            throw $e;                         // a real database fault must not be hidden
        }
    }
    return $cache[$key] ?? $default;
}

function setting_set(string $key, string $value): void
{
    global $conn;
    $stmt = $conn->prepare(
        'INSERT INTO settings (skey, svalue) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE svalue = VALUES(svalue)'
    );
    $stmt->bind_param('ss', $key, $value);
    $stmt->execute();
    $stmt->close();
}

/** setup | open | closed */
function election_status(): string
{
    return setting('election_status', 'setup');
}

function election_status_label(): string
{
    return match (election_status()) {
        'open'   => 'Voting open',
        'closed' => 'Voting closed',
        default  => 'Not started',
    };
}

function votes_per_voter(): int
{
    return max(1, (int) setting('votes_per_voter', '1'));
}

/* ------------------------------------------------------------------ *
 * One-shot messages that survive a redirect
 * ------------------------------------------------------------------ */

function flash(string $message, string $type = 'ok'): void
{
    $_SESSION['flash'][] = ['message' => $message, 'type' => $type];
}

function flash_render(): string
{
    if (empty($_SESSION['flash'])) {
        return '';
    }
    $html = '';
    foreach ($_SESSION['flash'] as $f) {
        $html .= '<div class="notice notice--' . e($f['type']) . '">' . e($f['message']) . '</div>';
    }
    unset($_SESSION['flash']);
    return $html;
}

/* ------------------------------------------------------------------ *
 * Candidate photo uploads
 * ------------------------------------------------------------------ */

/**
 * Validate and store an uploaded photo.
 *
 * Returns the stored filename, or null when no file was sent.
 * Throws RuntimeException with a message safe to show the user.
 */
function store_photo(array $file, array $appConfig): ?string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($file['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The photo did not finish uploading. Try again.');
    }
    if ($file['size'] > $appConfig['max_photo_bytes']) {
        throw new RuntimeException('That photo is larger than 2 MB. Use a smaller image.');
    }

    // Trust the file's actual contents, never its name or the browser's stated type.
    $info = @getimagesize($file['tmp_name']);
    $allowed = [
        IMAGETYPE_JPEG => 'jpg',
        IMAGETYPE_PNG  => 'png',
        IMAGETYPE_WEBP => 'webp',
    ];
    if ($info === false || !isset($allowed[$info[2]])) {
        throw new RuntimeException('Only JPG, PNG or WebP images are accepted.');
    }

    // Generate our own filename so a file called "shell.php" can never land on disk.
    $filename = 'cand_' . random_code(12) . '.' . $allowed[$info[2]];
    $dir      = __DIR__ . '/../' . $appConfig['upload_dir'];

    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        throw new RuntimeException('The uploads folder is missing and could not be created.');
    }
    if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $filename)) {
        throw new RuntimeException('Could not save the photo. Check folder permissions.');
    }

    return $filename;
}

/** Delete a stored photo, ignoring anything that looks like a path. */
function delete_photo(?string $filename, array $appConfig): void
{
    if (!$filename || basename($filename) !== $filename) {
        return;
    }
    $path = __DIR__ . '/../' . $appConfig['upload_dir'] . '/' . $filename;
    if (is_file($path)) {
        @unlink($path);
    }
}
