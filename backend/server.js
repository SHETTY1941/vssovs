'use strict';
const app = require('./app');
const config = require('./config');
const db = require('./config/db');

const server = app.listen(config.port, () => {
  console.log(`[vsstovs] API listening on port ${config.port}`);
  // Warm up: create the database / session table now if MySQL is already up.
  db.ready().then(
    () => console.log('[vsstovs] MySQL ready'),
    (e) => console.warn('[vsstovs] MySQL not ready yet:', e.code || e.message)
  );
});

function shutdown(signal) {
  console.log(`[vsstovs] ${signal} received, closing`);
  server.close(() => db.close().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
