import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API runs separately (npm run dev in backend/); Vite
// forwards /api and /uploads to it so the browser sees one origin, exactly
// as it does behind nginx in Docker.
const API = process.env.VITE_API_PROXY || 'http://localhost:4000';

// Old .php addresses → new pages (nginx does the same in Docker).
const LEGACY = {
  '/index.php': '/', '/setup.php': '/setup', '/adminlogin.php': '/admin/login',
  '/admindashboard.php': '/admin', '/managevoter.php': '/admin/voters',
  '/managecandidate.php': '/admin/candidates', '/generateQR.php': '/admin/cards',
  '/results.php': '/results', '/voterlogin.php': '/vote', '/voterpanel.php': '/ballot',
  '/votesuccess.php': '/',
};
const legacyRedirects = {
  name: 'vsstovs-legacy-redirects',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const [p, qs] = req.url.split('?');
      if (!LEGACY[p]) return next();
      const keepQuery = ['/managevoter.php', '/managecandidate.php', '/results.php'].includes(p);
      res.statusCode = 301;
      res.setHeader('Location', LEGACY[p] + (keepQuery && qs ? `?${qs}` : ''));
      return res.end();
    });
  },
};

export default defineConfig({
  plugins: [react(), legacyRedirects],
  server: {
    port: 5173,
    proxy: { '/api': API, '/uploads': API },
  },
  build: {
    sourcemap: false,
    // Fonts stay as files (never inlined) so the CSP can stay strict.
    assetsInlineLimit: 0,
  },
});
