import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works on a GitHub Pages project path and on any custom domain.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false },
});
