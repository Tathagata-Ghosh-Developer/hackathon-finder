import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works on a GitHub Pages project path and on any custom domain.
// Two pages: the site (index.html) and the living design suite (design.html).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'index.html'), design: resolve(import.meta.dirname, 'design.html') },
    },
  },
});
