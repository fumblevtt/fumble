import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import oxlintPlugin from 'vite-plugin-oxlint';

const WS_PREFIX = '/api/ws';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const envDir = './env';
  const env = loadEnv(mode, envDir);
  const API_REGEXP = new RegExp(`^${env.VITE_API_BASE_URL}/`);

  return {
    envDir,
    server: {
      port: 5173,
      // proxy: {
      //   [`${env.VITE_API_BASE_URL}/`]: {
      //     target: 'https://localhost:7150',
      //     secure: false,
      //     changeOrigin: true,
      //     rewrite: path => path.replace(API_REGEXP, ''),
      //   },
      //   '/api/ws': {
      //     target: 'wss://localhost:7150',
      //     ws: true,
      //     secure: false,
      //     changeOrigin: true,
      //     rewriteWsOrigin: true,
      //     rewrite: path => path.replace(new RegExp(`^${WS_PREFIX}`), ''), // strip /api/ws
      //   },
      // },
    },
    resolve: {
      alias: {
        '@/': `${path.resolve(__dirname, './src')}/`,
      },
    },
    plugins: [
      // tanstackRouter({
      //   target: 'react',
      //   autoCodeSplitting: true,
      // }),
      react(),
      oxlintPlugin(),
    ],
  };
});

