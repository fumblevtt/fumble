import { type ClientAssets, createClientRoutes } from './client-routes';
import { initializeDatabase } from './db/client';
import { ensureSecrets, validateEnv } from './setup';

/** Without client assets, as in development, Vite serves the client. */
export async function startServer({ clientAssets }: { clientAssets?: ClientAssets } = {}) {
  ensureSecrets();

  console.log('Validating environment variables...');
  validateEnv();

  // Loaded only now: they read the token secrets when loaded.
  const [
    { webApi },
    { serveModuleFile, clearModuleDownloads },
    { engine, initSocketServer },
    { SetupService },
  ] = await Promise.all([
    import('./app'),
    import('./modules/room-module/service'),
    import('./socket'),
    import('./modules/setup'),
  ]);

  console.log('Initializing database...');
  initializeDatabase();
  await clearModuleDownloads();

  console.log('Initializing socket server...');
  initSocketServer();

  console.log('Starting server...');
  const { fetch: sioFetch, websocket } = engine.handler();
  const clientRoutes = clientAssets ? createClientRoutes(clientAssets) : {};
  const server = Bun.serve({
    port: process.env.PORT,
    // A second instance on the same port would split the players between two servers.
    reusePort: false,

    websocket,

    routes: {
      ...clientRoutes,
      '/socket.io/*': (req, server) => sioFetch(req, server),
      '/socket.io/': (req, server) => sioFetch(req, server),
      '/api/modules/*': (req) => serveModuleFile(req),
      '/api/*': (req) => webApi.handle(req),
    },

    development: process.env.NODE_ENV !== 'production',
    maxRequestBodySize: 32 * 1024 * 1024,
  });

  const url = process.env.PUBLIC_URL ?? `http://localhost:${server.port}`;
  console.log(`Listening on ${url}`);
  if (SetupService.isRequired()) {
    console.log(
      `\nNo administrator yet. Create one at ${new URL('/setup', url).href}\nwith the setup code: ${SetupService.issueCode()}\n`,
    );
  }
}
