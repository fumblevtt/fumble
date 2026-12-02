// A stand-in OpenID provider for the e2e tests: it signs in whoever the `e2e_oidc_user` cookie names,
// without asking. The server trusts its ID tokens because they come straight from its token
// endpoint, as with any provider, so they are not signed.

import { OIDC_CLIENT_ID, OIDC_ISSUER, OIDC_PORT, OIDC_USER_COOKIE, type OidcUser } from './oidc';

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

const users = new Map<string, OidcUser>();

const json = (body: object) => Response.json(body, { headers: { 'cache-control': 'no-store' } });

Bun.serve({
  port: OIDC_PORT,
  async fetch(request) {
    const url = new URL(request.url);
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return json({
          issuer: OIDC_ISSUER,
          authorization_endpoint: `${OIDC_ISSUER}/authorize`,
          token_endpoint: `${OIDC_ISSUER}/token`,
          userinfo_endpoint: `${OIDC_ISSUER}/userinfo`,
          jwks_uri: `${OIDC_ISSUER}/jwks`,
          response_types_supported: ['code'],
          id_token_signing_alg_values_supported: ['RS256'],
        });
      case '/authorize': {
        const cookie = request.headers
          .get('cookie')
          ?.split('; ')
          .find((entry) => entry.startsWith(`${OIDC_USER_COOKIE}=`));
        if (!cookie) return new Response('No e2e user', { status: 400 });
        const user = JSON.parse(
          Buffer.from(cookie.slice(OIDC_USER_COOKIE.length + 1), 'base64url').toString(),
        ) as OidcUser;
        const code = crypto.randomUUID();
        users.set(code, user);
        const back = new URL(url.searchParams.get('redirect_uri') ?? '');
        back.searchParams.set('code', code);
        back.searchParams.set('state', url.searchParams.get('state') ?? '');
        return Response.redirect(back.href, 302);
      }
      case '/token': {
        const code = new URLSearchParams(await request.text()).get('code') ?? '';
        const user = users.get(code);
        if (!user) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        const now = Math.floor(Date.now() / 1000);
        const claims = { iss: OIDC_ISSUER, aud: OIDC_CLIENT_ID, iat: now, exp: now + 600 };
        return json({
          access_token: code,
          token_type: 'Bearer',
          id_token: `${encode({ alg: 'RS256' })}.${encode({ ...claims, sub: user.sub })}.e2e`,
        });
      }
      case '/userinfo': {
        const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
        const user = users.get(token);
        if (!user) return new Response(null, { status: 401 });
        return json({ ...user, email_verified: true });
      }
      default:
        return new Response(null, { status: 404 });
    }
  },
});
