import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API runs separately (npm run dev in backend/); Vite
// forwards /api and /uploads to it so the browser sees one origin, exactly
// as it does behind nginx in Docker.
const API = process.env.VITE_API_PROXY || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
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
