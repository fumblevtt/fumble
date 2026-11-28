export type ClientAssets = Record<string, string>;

const IMMUTABLE = 'public, max-age=31536000, immutable';

const serve = (urlPath: string, filePath: string) => {
  const headers = {
    // By the URL: files embedded in a binary get a hash in their name.
    'content-type': Bun.file(urlPath).type,
    // Vite puts a content hash in the names of everything under /assets.
    'cache-control': urlPath.startsWith('/assets/') ? IMMUTABLE : 'no-cache',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
  };
  return () => new Response(Bun.file(filePath), { headers });
};

export function createClientRoutes(assets: ClientAssets): Record<string, () => Response> {
  const index = assets['/index.html'];
  if (!index) throw new Error('The client build has no index.html');

  return {
    ...Object.fromEntries(Object.entries(assets).map(([path, file]) => [path, serve(path, file)])),
    // A chunk of an older build: the app page in its place would fail as a script.
    '/assets/*': () => new Response('Not Found', { status: 404 }),
    '/*': serve('/index.html', index),
  };
}
