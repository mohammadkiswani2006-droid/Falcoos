import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The browser sees one address, so the login cookie works without CORS.
  server: { proxy: { '/api': 'http://localhost:5116' } },
});
