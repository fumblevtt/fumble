import tailwindcss from '@tailwindcss/vite';
import tanstackRouter from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { TLSSocket } from 'node:tls';
import { defaultClientConditions, defineConfig, type ProxyOptions } from 'vite';
import svgr from 'vite-plugin-svgr';

const serverUrl = `http://localhost:${process.env.SERVER_PORT ?? '8000'}`;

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

export default defineConfig({
  optimizeDeps: {
    force: true,
  },
  envDir: './env',
  server: {
    allowedHosts: true,
    port: 5173,
    proxy: {
      '/api/': {
        target: serverUrl,
        secure: false,
        changeOrigin: true,
        configure: rewriteCookiePath,
      },
      '/socket.io/': {
        target: serverUrl,
        changeOrigin: true,
        xfwd: true,
        ws: true,
        configure: configureSocketProxy,
      },
    },
  },
  resolve: {
    // Linked workspace packages (drawback) are compiled from source, so their dist builds
    // can never be stale.
    conditions: ['source', ...defaultClientConditions],
    dedupe: ['react', 'react-dom'],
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
  ],
});
