import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { canal } from './scripts/essai.mjs';

export default defineConfig({
  root: 'src/interface', base: './', plugins: [react()],
  define: canal(false), // « false » pour la version publique, voir scripts/build.mjs
  build: { outDir: '../../dist/interface', emptyOutDir: true, target: 'chrome140', assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 900 },
});
