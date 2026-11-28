'use strict';
/**
 * Application configuration.
 *
 * Replaces config.php. Every value comes from an environment variable, with
 * the same defaults the PHP template used, so nothing secret is ever written
 * into the source tree.
 */
const path = require('path');

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function int(name, fallback) {
  const n = parseInt(env(name, ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

const config = {
  env: env('NODE_ENV', 'development'),
  port: int('PORT', 4000),

  db: {
    host: env('DB_HOST', 'localhost'),
    port: int('DB_PORT', 3306),
    user: env('DB_USER', 'root'),
    // An explicitly empty DB_PASS is allowed (stock XAMPP has no root password).
    pass: process.env.DB_PASS !== undefined ? process.env.DB_PASS : '',
    name: env('DB_NAME', 'online_election'),
    connectionLimit: int('DB_POOL_SIZE', 10),
    // Encrypted connection, needed by cloud MySQL services (TiDB Cloud, Aiven,
    // AWS RDS, …). The server certificate is always verified.
    ssl: ['true', '1', 'yes', 'required'].includes(String(env('DB_SSL', 'false')).toLowerCase()),
    // Optional CA certificate file, for services with their own CA (e.g. Aiven's ca.pem).
    sslCa: env('DB_SSL_CA', ''),
  },

  app: {
    name: env('APP_NAME', 'VSSTOVS Committee Election'),
    timezone: env('APP_TIMEZONE', 'Asia/Kolkata'),

    // Where candidate photos are written.
    uploadDir: path.resolve(env('UPLOAD_DIR', path.join(__dirname, '..', 'uploads'))),
    maxPhotoBytes: 2 * 1024 * 1024, // 2 MB, as before
    // "disk" keeps photos in UPLOAD_DIR. "database" keeps them in MySQL —
    // needed on hosts whose disk is wiped on every restart (Render free plan).
    photoStorage: env('PHOTO_STORAGE', 'disk') === 'database' ? 'database' : 'disk',
    maxCsvBytes: 4 * 1024 * 1024, // PHP image used upload_max_filesize=4M

    // Wrong-password attempts allowed per 15 minutes, per session.
    loginAttemptLimit: int('LOGIN_ATTEMPT_LIMIT', 5),
  },

  session: {
    // Required in production. A random value is generated for development so
    // the server still starts, but sessions then die with every restart.
    secret: env('SESSION_SECRET', ''),
    cookieName: 'VSSTOVS',
    // PHP's default session.gc_maxlifetime is 1440 s (24 minutes idle).
    idleMinutes: int('SESSION_IDLE_MINUTES', 24),
    // "auto" = Secure flag only when the request arrived over HTTPS,
    // matching PHP's  'secure' => !empty($_SERVER['HTTPS']).
    secure: env('COOKIE_SECURE', 'auto'),
  },

  // How many reverse proxies sit in front of Express (nginx in Docker = 1).
  trustProxy: int('TRUST_PROXY', 1),

  // Extra network-level throttle on officer sign-in, on top of the original
  // per-session limit. Generous enough never to bother a real officer.
  adminLoginIpLimit: int('ADMIN_LOGIN_IP_LIMIT', 30),

  // bcrypt work factor for new hashes. Older hashes (PHP used 10) are
  // upgraded automatically the next time that person signs in.
  bcryptCost: int('BCRYPT_COST', 12),
  // An officer session ends after this many hours even if it is in use.
  adminSessionHours: int('ADMIN_SESSION_HOURS', 12),
};

if (!config.session.secret) {
  if (config.env === 'production') {
    throw new Error('SESSION_SECRET must be set in production. See .env.example.');
  }
  config.session.secret = require('crypto').randomBytes(32).toString('hex');
  // eslint-disable-next-line no-console
  console.warn('[config] SESSION_SECRET not set; using a random one for this run.');
}

if (!/^[A-Za-z0-9_]+$/.test(config.db.name)) {
  // Same rule setup.php applied before creating the database.
  throw new Error('DB_NAME may only contain letters, numbers and underscores.');
}

module.exports = config;
