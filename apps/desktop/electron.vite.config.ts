import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      externalizeDeps: {
        exclude: ['@moddiscordbot/core', '@moddiscordbot/store'],
      },
    },
    resolve: {
      alias: {
        '@shared': path.resolve(import.meta.dirname, 'src/shared'),
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
        },
      },
    },
    resolve: {
      alias: {
        '@shared': path.resolve(import.meta.dirname, 'src/shared'),
      },
    },
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': path.resolve(import.meta.dirname, 'src/renderer'),
        '@shared': path.resolve(import.meta.dirname, 'src/shared'),
      },
    },
    plugins: [react()],
  },
});
