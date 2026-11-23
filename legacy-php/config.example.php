<?php
/**
 * VSSTOVS Committee Voting System — configuration
 *
 * TEMPLATE. Copy this file to config.php and fill in your own values:
 *
 *     cp config.example.php config.php
 *
 * config.php is listed in .gitignore, so your real credentials never reach the
 * repository. This template is safe to commit.
 */

return [
    'db' => [
        // Environment variables win when present (Docker, Codespaces, most
        // hosts). Otherwise these defaults match a stock XAMPP install.
        'host' => getenv('DB_HOST') ?: 'localhost',
        'user' => getenv('DB_USER') ?: 'root',
        'pass' => getenv('DB_PASS') !== false ? getenv('DB_PASS') : '',
        'name' => getenv('DB_NAME') ?: 'online_election',
    ],

    'app' => [
        'name'     => 'VSSTOVS Committee Election',
        'timezone' => 'Asia/Kolkata',

        // Where candidate photos are written (relative to this file).
        'upload_dir'      => 'uploads',
        'max_photo_bytes' => 2 * 1024 * 1024,   // 2 MB

        // Wrong-password attempts allowed per 15 minutes, per session.
        'login_attempt_limit' => 5,
    ],
];
