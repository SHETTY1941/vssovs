<?php
/**
 * VSSTOVS Committee Voting System — configuration
 *
 * This is the only file you need to edit when moving the system to a new
 * server. Keep it out of any public code repository.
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
