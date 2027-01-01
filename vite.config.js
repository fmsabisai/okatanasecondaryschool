import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// The application's index.html lives in src/, so Vite's root is src/.
// Static files (favicon, knowledge base JSON) live in public/ at the project root,
// and the production build is written to dist/ at the project root, which is the
// folder Firebase Hosting serves (see firebase.json) and the folder you upload to
// Hostinger's public_html when migrating.
export default defineConfig({
  // '/' on Firebase Hosting; '/okatanasecondaryschool/' on GitHub Pages (see .github/workflows/pages.yml).
  base: process.env.SITE_BASE || '/',
  root: path.resolve(projectRoot, 'src'),
  publicDir: path.resolve(projectRoot, 'public'),
  envDir: projectRoot,
  plugins: [react()],
  build: {
    outDir: path.resolve(projectRoot, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          firebase: [
            'firebase/app',
            'firebase/auth',
            'firebase/firestore',
            'firebase/database'
          ]
        }
      }
    }
  },
  optimizeDeps: {
    // The in-browser embedding model is loaded lazily by ragService.js.
    // Excluding it from pre-bundling keeps its WebAssembly runtime intact.
    exclude: ['@huggingface/transformers']
  },
  server: {
    port: 5173,
    open: true
  },
  preview: {
    port: 4173
  }
});
