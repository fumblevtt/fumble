import tailwindcss from '@tailwindcss/vite';
import tanstackRouter from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { TLSSocket } from 'node:tls';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import svgr from 'vite-plugin-svgr';

const rewriteCookiePath: ProxyOptions['configure'] = (proxy) => {
  proxy.on('proxyRes', (proxyRes) => {
    const setCookie = proxyRes.headers['set-cookie'];
    if (!setCookie) return;
    proxyRes.headers['set-cookie'] = setCookie.map((cookie) =>
      cookie.replace(/Path=\/rooms/g, 'Path=/api/rooms'),
    );
  });
};

const configureSocketProxy: ProxyOptions['configure'] = (proxy, options) => {
  rewriteCookiePath(proxy, options);
  proxy.on('proxyReqWs', (proxyReq, req) => {
    const host = req.headers.host;
    if (host) proxyReq.setHeader('x-forwarded-host', host);
    proxyReq.setHeader('x-forwarded-proto', req.socket instanceof TLSSocket ? 'https' : 'http');
  });
};

/** Excalidraw loads its fonts from a CDN unless the app serves them: see EXCALIDRAW_ASSET_PATH. */
const excalidrawFonts = (): Plugin => ({
  name: 'excalidraw-fonts',
  apply: 'build',
  async writeBundle({ dir }) {
    if (!dir) return;
    const fonts = path.resolve(
      import.meta.dirname,
      'node_modules/@excalidraw/excalidraw/dist/prod/fonts',
    );
    await cp(fonts, path.join(dir, 'fonts'), { recursive: true });
  },
});

export default defineConfig({
  optimizeDeps: {
    force: true,
  },
  envDir: './env',
  define: {
    'process.env.IS_PREACT': JSON.stringify('true'),
  },
  server: {
    allowedHosts: true,
    port: 5173,
    proxy: {
      '/api/': {
        target: 'http://localhost:8000',
        secure: false,
        changeOrigin: true,
        configure: rewriteCookiePath,
      },
      '/socket.io/': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        xfwd: true,
        ws: true,
        configure: configureSocketProxy,
      },
    },
  },
  resolve: {
    alias: {
      '@client/': `${path.resolve(import.meta.dirname, './src')}/`,
    },
  },
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    svgr(),
    tailwindcss(),
    excalidrawFonts(),
  ],
});
