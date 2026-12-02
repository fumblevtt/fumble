import { getTestDatabase } from '@server/test/helpers';
import { AccountService } from '@server/modules/auth';
import { SetupService } from '@server/modules/setup';
import { ConflictError, ForbiddenError } from '@server/exceptions';
import { signInLimiter } from '@server/utils/rateLimit';
import { AccountPermission } from '@fumblevtt/shared';
import type { Mock } from 'bun:test';
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import Elysia from 'elysia';
import type { ProviderClient } from './index';
import { createOAuthController, providerClients } from './index';
import { isLocalPlainIssuer } from './providers/shared';

const db = getTestDatabase();

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = (claims: object) => `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`;

let idTokenClaims: object | undefined;
let userInfo: object | undefined;

const fakeClient = (name: string): ProviderClient => ({
  name,
  authorizationURL: async ({ state }) => {
    const url = new URL('https://provider.test/authorize');
    url.searchParams.set('state', state);
    return url;
  },
  exchange: async () => ({ accessToken: 'access', idTokenClaims, userInfo }),
});

const unreachableClient: ProviderClient = {
  name: 'Microsoft',
  authorizationURL: () => Promise.reject(new Error('discovery failed')),
  exchange: () => Promise.reject(new Error('discovery failed')),
};

const app = new Elysia().error({ ConflictError, ForbiddenError }).use(
  createOAuthController({
    google: fakeClient('Google'),
    github: fakeClient('GitHub'),
    microsoft: unreachableClient,
    oidc: fakeClient('Authelia'),
  }),
);

let fetchSpy: Mock<typeof fetch> | undefined;
let fetched: Request[] = [];

function mockFetch(routes: Record<string, unknown>) {
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const request = input instanceof Request ? input : new Request(input.toString(), init);
    fetched.push(request);
    const route = Object.keys(routes).find((prefix) => request.url.startsWith(prefix));
    return route ? Response.json(routes[route]) : new Response('not found', { status: 404 });
  }) as typeof fetch);
}

const get = (path: string, cookie?: string) =>
  app.handle(new Request(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));

const setCookies = (response: Response) =>
  new Map(response.headers.getSetCookie().map((header) => [header.split('=')[0], header] as const));

const cookieValue = (header: string | undefined) => header?.split(';')[0]?.split('=')[1] ?? '';

async function startFlow(provider: string) {
  const response = await get(`/auth/oauth/${provider}`);
  const cookies = setCookies(response);
  const state = cookieValue(cookies.get('oauth_state'));
  const verifier = cookieValue(cookies.get('oauth_code_verifier'));
  return {
    response,
    cookies,
    state,
    cookie: `oauth_state=${state}; oauth_code_verifier=${verifier}`,
  };
}

async function signIn(provider: string, claims?: object, extraCookie?: string) {
  idTokenClaims = claims;
  const { state, cookie } = await startFlow(provider);
  return get(
    `/auth/oauth/${provider}/callback?code=abc&state=${state}&scope=email`,
    extraCookie ? `${cookie}; ${extraCookie}` : cookie,
  );
}

const claimSetup = (setupCode: string) =>
  app.handle(
    new Request('http://localhost/auth/oauth/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ setupCode }),
    }),
  );

const googleClaims = (overrides: object = {}) => ({
  sub: crypto.randomUUID(),
  email: `${crypto.randomUUID()}@gmail.test`,
  email_verified: true,
  name: 'Gina Google',
  ...overrides,
});

const identityCount = (accountId: string) =>
  db
    .query<{ count: number }, [string]>(
      `SELECT count(*) AS count FROM account_identity WHERE account_id = ?`,
    )
    .get(accountId)?.count;

const signUpEnabled = process.env.SIGNUP_ENABLED;

afterEach(() => {
  process.env.SIGNUP_ENABLED = signUpEnabled;
  idTokenClaims = undefined;
  userInfo = undefined;
  fetched = [];
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});

describe('providerClients', () => {
  test('lets only a provider on this machine skip TLS', () => {
    const plain = (issuer: string) => isLocalPlainIssuer(new URL(issuer));
    expect(plain('http://localhost:9000')).toBe(true);
    expect(plain('http://127.0.0.1:9000')).toBe(true);
    expect(plain('http://[::1]:9000')).toBe(true);
    expect(plain('http://auth.example.test')).toBe(false);
    expect(plain('http://localhost.example.test')).toBe(false);
    expect(plain('https://localhost:9000')).toBe(false);
  });

  test('offers a provider only with its credentials and a public URL', () => {
    const credentials = {
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GITHUB_CLIENT_ID: 'id',
    };
    expect(Object.keys(providerClients(credentials))).toEqual([]);
    expect(
      Object.keys(providerClients({ ...credentials, PUBLIC_URL: 'https://vtt.test' })),
    ).toEqual(['google']);
  });

  test('sends GitHub to its authorize page with PKCE and the callback URL', async () => {
    const { github } = providerClients({
      PUBLIC_URL: 'https://vtt.test',
      GITHUB_CLIENT_ID: 'gh-id',
      GITHUB_CLIENT_SECRET: 'secret',
    });
    const url = await github?.authorizationURL({ state: 'state', codeVerifier: 'v'.repeat(43) });
    expect(`${url?.origin}${url?.pathname}`).toBe('https://github.com/login/oauth/authorize');
    expect(url?.searchParams.get('client_id')).toBe('gh-id');
    expect(url?.searchParams.get('redirect_uri')).toBe(
      'https://vtt.test/api/auth/oauth/github/callback',
    );
    expect(url?.searchParams.get('scope')).toBe('read:user user:email');
    expect(url?.searchParams.get('code_challenge_method')).toBe('S256');
  });

  test("exchanges a GitHub code for GitHub's token response", async () => {
    const { github } = providerClients({
      PUBLIC_URL: 'https://vtt.test',
      GITHUB_CLIENT_ID: 'gh-id',
      GITHUB_CLIENT_SECRET: 'secret',
    });
    mockFetch({
      'https://github.com/login/oauth/access_token': {
        access_token: 'gho_token',
        token_type: 'bearer',
        scope: 'read:user,user:email',
      },
    });
    const tokens = await github?.exchange(new URLSearchParams('code=abc&state=state'), {
      state: 'state',
      codeVerifier: 'v'.repeat(43),
    });
    expect(tokens).toEqual({ accessToken: 'gho_token', idTokenClaims: undefined });
    const tokenRequest = fetched.find((request) => request.url.endsWith('/access_token'));
    const body = new URLSearchParams(await tokenRequest?.text());
    expect(body.get('redirect_uri')).toBe('https://vtt.test/api/auth/oauth/github/callback');
  });

  test('accepts ID tokens from any Microsoft tenant through the common endpoint', async () => {
    const { microsoft } = providerClients({
      PUBLIC_URL: 'https://vtt.test',
      MICROSOFT_CLIENT_ID: 'ms-id',
      MICROSOFT_CLIENT_SECRET: 'secret',
    });
    const now = Math.floor(Date.now() / 1000);
    const tenant = crypto.randomUUID();
    const claims = {
      iss: `https://login.microsoftonline.com/${tenant}/v2.0`,
      tid: tenant,
      aud: 'ms-id',
      sub: 'ms-subject',
      iat: now,
      exp: now + 600,
      email: 'mia@contoso.test',
    };
    mockFetch({
      'https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration': {
        issuer: 'https://login.microsoftonline.com/{tenantid}/v2.0',
        authorization_endpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
        token_endpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        jwks_uri: 'https://login.microsoftonline.com/common/discovery/v2.0/keys',
        id_token_signing_alg_values_supported: ['RS256'],
      },
      'https://login.microsoftonline.com/common/oauth2/v2.0/token': {
        access_token: 'ms-token',
        token_type: 'Bearer',
        id_token: idToken(claims),
      },
    });

    const flow = { state: 'state', codeVerifier: 'v'.repeat(43) };
    const url = await microsoft?.authorizationURL(flow);
    expect(url?.pathname).toBe('/common/oauth2/v2.0/authorize');

    const tokens = await microsoft?.exchange(new URLSearchParams('code=abc&state=state'), flow);
    expect(tokens?.idTokenClaims).toMatchObject({ sub: 'ms-subject', email: 'mia@contoso.test' });
  });

  test('signs in to a custom OpenID provider with the email from its userinfo', async () => {
    const { oidc } = providerClients({
      PUBLIC_URL: 'https://vtt.test',
      OIDC_ISSUER: 'https://auth.example.test',
      OIDC_CLIENT_ID: 'vtt',
      OIDC_CLIENT_SECRET: 'secret',
      OIDC_NAME: 'Authelia',
    });
    expect(oidc?.name).toBe('Authelia');

    const now = Math.floor(Date.now() / 1000);
    mockFetch({
      'https://auth.example.test/.well-known/openid-configuration': {
        issuer: 'https://auth.example.test',
        authorization_endpoint: 'https://auth.example.test/api/oidc/authorization',
        token_endpoint: 'https://auth.example.test/api/oidc/token',
        userinfo_endpoint: 'https://auth.example.test/api/oidc/userinfo',
        jwks_uri: 'https://auth.example.test/jwks.json',
        id_token_signing_alg_values_supported: ['RS256'],
      },
      'https://auth.example.test/api/oidc/token': {
        access_token: 'authelia-token',
        token_type: 'Bearer',
        id_token: idToken({
          iss: 'https://auth.example.test',
          aud: 'vtt',
          sub: 'authelia-subject',
          iat: now,
          exp: now + 600,
        }),
      },
      'https://auth.example.test/api/oidc/userinfo': {
        sub: 'authelia-subject',
        email: 'alice@example.test',
        email_verified: true,
        preferred_username: 'alice',
      },
    });

    const flow = { state: 'state', codeVerifier: 'v'.repeat(43) };
    const url = await oidc?.authorizationURL(flow);
    expect(url?.href).toStartWith('https://auth.example.test/api/oidc/authorization?');

    const tokens = await oidc?.exchange(new URLSearchParams('code=abc&state=state'), flow);
    const tokenRequest = fetched.find((request) => request.url.endsWith('/api/oidc/token'));
    expect(tokenRequest?.headers.get('authorization')).toStartWith('Basic ');
    expect(tokens?.userInfo).toMatchObject({ email: 'alice@example.test' });
  });
});

describe('OAuthController', () => {
  test('lists the configured providers and whether sign-up is open', async () => {
    const response = await get('/auth/options');
    expect(await response.json()).toEqual({
      signUpEnabled: true,
      providers: [
        { id: 'google', name: 'Google' },
        { id: 'github', name: 'GitHub' },
        { id: 'microsoft', name: 'Microsoft' },
        { id: 'oidc', name: 'Authelia' },
      ],
    });

    process.env.SIGNUP_ENABLED = 'false';
    expect(await (await get('/auth/options')).json()).toMatchObject({ signUpEnabled: false });
  });

  test('with sign-up closed, only accounts that linked the provider before sign in', async () => {
    const claims = googleClaims();
    process.env.SIGNUP_ENABLED = 'false';
    const refused = await signIn('google', claims);
    expect(refused.headers.get('location')).toBe('/login?error=signup_closed');
    expect(setCookies(refused).has('account_access_token')).toBe(false);

    process.env.SIGNUP_ENABLED = 'true';
    await signIn('google', claims);

    process.env.SIGNUP_ENABLED = 'false';
    expect((await signIn('google', claims)).headers.get('location')).toBe('/');
  });

  test("with sign-up closed, the hoster's own OpenID provider still creates accounts", async () => {
    process.env.SIGNUP_ENABLED = 'false';
    userInfo = { sub: 'x', email: `${crypto.randomUUID()}@example.test`, email_verified: true };
    const response = await signIn('oidc', { sub: crypto.randomUUID() });
    expect(response.headers.get('location')).toBe('/');
  });

  test('rejects unconfigured and unknown providers', async () => {
    const onlyGoogle = new Elysia().use(createOAuthController({ google: fakeClient('Google') }));
    const response = await onlyGoogle.handle(new Request('http://localhost/auth/oauth/github'));
    expect(response.status).toBe(404);
    expect((await get('/auth/oauth/myspace')).status).toBe(422);
  });

  test('returns to the login page when the provider cannot be reached', async () => {
    const response = await get('/auth/oauth/microsoft');
    expect(response.headers.get('location')).toBe('/login?error=oauth_failed');
    expect(setCookies(response).has('oauth_state')).toBe(false);
  });

  test('redirects to the provider with state kept in a lax, httpOnly cookie', async () => {
    const { response, cookies, state } = await startFlow('google');
    expect(response.status).toBe(302);
    expect(new URL(response.headers.get('location') ?? '').searchParams.get('state')).toBe(state);

    const stateCookie = cookies.get('oauth_state');
    expect(stateCookie).toContain('HttpOnly');
    expect(stateCookie).toContain('SameSite=Lax');
    expect(stateCookie).toContain('Path=/api/auth/oauth');
    expect(cookies.get('oauth_code_verifier')).toContain('HttpOnly');
  });

  test('creates an account on first sign-in and reuses it after', async () => {
    const claims = googleClaims();
    const first = await signIn('google', claims);
    expect(first.status).toBe(302);
    expect(first.headers.get('location')).toBe('/');

    const cookies = setCookies(first);
    expect(cookies.get('account_access_token')).toContain('HttpOnly');
    expect(cookies.get('account_session')).toStartWith('account_session=1');
    expect(cookies.get('oauth_state')).toContain('Max-Age=0');
    expect(cookies.get('oauth_state')).toContain('Path=/api/auth/oauth');

    const account = db
      .query<{ id: string; name: string }, [string]>(`SELECT * FROM accounts WHERE email = ?`)
      .get(claims.email);
    expect(account?.name).toBe('Gina Google');

    const second = await signIn('google', { ...claims, email: 'changed@gmail.test' });
    expect(second.headers.get('location')).toBe('/');
    expect(identityCount(account?.id ?? '')).toBe(1);
  });

  test('the created account cannot sign in with a password', async () => {
    const claims = googleClaims();
    await signIn('google', claims);
    expect(await AccountService.verifyCredentials({ email: claims.email, password: '' })).toBe(
      null,
    );
  });

  test('the account has no password and keeps a name its owner changed', async () => {
    const claims = googleClaims();
    await signIn('google', claims);
    const account = db
      .query<{ id: string }, [string]>(`SELECT id FROM accounts WHERE email = ?`)
      .get(claims.email);
    const id = account?.id ?? '';
    expect(AccountService.hasPassword(id)).toBe(false);

    await AccountService.update(id, { name: 'Gina' });
    await signIn('google', claims);
    expect(AccountService.get(id)?.name).toBe('Gina');
  });

  test('refuses a state that does not match the cookie', async () => {
    idTokenClaims = googleClaims();
    const { cookie } = await startFlow('google');
    const response = await get('/auth/oauth/google/callback?code=abc&state=forged', cookie);
    expect(response.headers.get('location')).toBe('/login?error=oauth_failed');
    expect(setCookies(response).has('account_access_token')).toBe(false);
  });

  test('refuses a callback without the flow cookies', async () => {
    const response = await get('/auth/oauth/google/callback?code=abc&state=abc');
    expect(response.headers.get('location')).toBe('/login?error=oauth_failed');
  });

  test('refuses an unverified Google email', async () => {
    const response = await signIn('google', googleClaims({ email_verified: false }));
    expect(response.headers.get('location')).toBe('/login?error=oauth_failed');
  });

  test('does not link an email that already has an account', async () => {
    const email = `${crypto.randomUUID()}@example.com`;
    await AccountService.create({
      name: 'Existing',
      email,
      password: 'secret-password',
      confirmPassword: 'secret-password',
    });

    const response = await signIn('google', googleClaims({ email: email.toUpperCase() }));
    expect(response.headers.get('location')).toBe('/login?error=email_in_use');
    expect(setCookies(response).has('account_access_token')).toBe(false);
  });

  test('signs in with GitHub using its primary verified email', async () => {
    const email = `${crypto.randomUUID()}@github.test`;
    mockFetch({
      'https://api.github.com/user/emails': [
        { email: 'other@github.test', primary: false, verified: true },
        { email, primary: true, verified: true },
      ],
      'https://api.github.com/user': { id: 4242, login: 'octo', name: null },
    });

    const response = await signIn('github');
    expect(response.headers.get('location')).toBe('/');
    const account = db
      .query<{ name: string }, [string]>(`SELECT name FROM accounts WHERE email = ?`)
      .get(email);
    expect(account?.name).toBe('octo');
  });

  test('signs in to a custom OpenID provider with claims from its userinfo', async () => {
    const email = `${crypto.randomUUID()}@example.test`;
    userInfo = { sub: 'ignored', email, email_verified: true, preferred_username: 'alice' };

    const response = await signIn('oidc', { sub: crypto.randomUUID() });
    expect(response.headers.get('location')).toBe('/');
    const account = db
      .query<{ name: string }, [string]>(`SELECT name FROM accounts WHERE email = ?`)
      .get(email);
    expect(account?.name).toBe('alice');
  });

  test('refuses an unverified email from a custom OpenID provider', async () => {
    userInfo = { sub: 'x', email: `${crypto.randomUUID()}@example.test` };
    const response = await signIn('oidc', { sub: crypto.randomUUID() });
    expect(response.headers.get('location')).toBe('/login?error=oauth_failed');
  });
});

describe('setup with a provider', () => {
  const permissionOf = (email: string) =>
    db
      .query<{ permission: string }, [string]>(`SELECT permission FROM accounts WHERE email = ?`)
      .get(email)?.permission;

  async function claimCookie() {
    const response = await claimSetup(SetupService.issueCode());
    expect(response.status).toBe(204);
    return setCookies(response).get('setup_claim')?.split(';')[0] ?? '';
  }

  const removeAdministrators = () =>
    db.query(`DELETE FROM accounts WHERE permission = ?`).run(AccountPermission.Admin);

  beforeEach(removeAdministrators);
  afterEach(() => {
    removeAdministrators();
    signInLimiter.clear();
  });

  test('refuses a wrong setup code without a claim cookie', async () => {
    SetupService.issueCode();
    const response = await claimSetup('wrong-code');
    expect(response.status).toBe(403);
    expect(setCookies(response).has('setup_claim')).toBe(false);
  });

  test('keeps the claim in an httpOnly cookie for the sign-in flow', async () => {
    const response = await claimSetup(SetupService.issueCode());
    const cookie = setCookies(response).get('setup_claim');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth/oauth');
  });

  test('makes the account that signs in with the claim the administrator', async () => {
    process.env.SIGNUP_ENABLED = 'false';
    const claim = await claimCookie();
    const claims = googleClaims();

    const response = await signIn('google', claims, claim);
    expect(response.headers.get('location')).toBe('/');
    expect(setCookies(response).get('setup_claim')).toContain('Max-Age=0');
    expect(permissionOf(claims.email)).toBe(AccountPermission.Admin);
    expect(SetupService.isRequired()).toBe(false);

    const other = googleClaims();
    process.env.SIGNUP_ENABLED = 'true';
    await signIn('google', other, claim);
    expect(permissionOf(other.email)).toBe(AccountPermission.User);
  });

  test('refuses the claim once the instance is set up', async () => {
    SetupService.issueCode();
    AccountService.insert({
      name: 'Admin',
      email: `${crypto.randomUUID()}@example.test`,
      passwordHash: 'x',
      permission: AccountPermission.Admin,
    });
    expect((await claimSetup('anything')).status).toBe(409);
  });

  test('returns failures of a claimed sign-in to the setup page', async () => {
    const claim = await claimCookie();
    const response = await signIn('google', googleClaims({ email_verified: false }), claim);
    expect(response.headers.get('location')).toBe('/setup?error=oauth_failed');
  });
});
