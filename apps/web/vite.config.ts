import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@synopsis/world-engine/renderer-mode': path.resolve(__dirname, '../../packages/world-engine/src/runtime/hubRendererMode.ts'),
      '@synopsis/world-engine/experimental': path.resolve(__dirname, '../../packages/world-engine/src/runtime/createExperimentalHubGame.ts'),
      '@synopsis/world-engine/avatar': path.resolve(__dirname, '../../packages/world-engine/src/avatar.ts'),
      '@synopsis/world-engine/solar': path.resolve(__dirname, '../../packages/world-engine/src/stationSolar.ts'),
      '@synopsis/world-engine/audio': path.resolve(__dirname, '../../packages/world-engine/src/audio/WorldAudioManager.ts'),
      '@synopsis/world-engine': path.resolve(__dirname, '../../packages/world-engine/src/index.ts'),
      'phaser': path.resolve(__dirname, 'node_modules/.pnpm/phaser@4.2.1/node_modules/phaser'),
      'three': path.resolve(__dirname, 'node_modules/.pnpm/three@0.187.0/node_modules/three'),
    },
  },
  optimizeDeps: {
    exclude: ['@synopsis/world-engine'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    watch: {
      ignored: ['!**/packages/world-engine/**'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
