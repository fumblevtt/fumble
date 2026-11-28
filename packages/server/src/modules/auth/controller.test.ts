import { getTestDatabase } from '@server/test/helpers';
import { afterEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { AuthController } from './index';

getTestDatabase();

const app = new Elysia().use(AuthController);

function post(path: string, init: { body?: unknown; cookie?: string } = {}) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    }),
  );
}

function setCookies(response: Response) {
  return new Map(
    response.headers.getSetCookie().map((header) => [header.split('=')[0], header] as const),
  );
}

async function register() {
  const email = `${crypto.randomUUID()}@example.com`;
  const response = await post('/auth/register', {
    body: { name: 'Test', email, password: 'secret-password', confirmPassword: 'secret-password' },
  });
  return { email, response };
}

describe('AuthController session hint cookie', () => {
  test('register sets a client-readable account_session cookie next to the tokens', async () => {
    const { response } = await register();
    expect(response.status).toBe(201);

    const cookies = setCookies(response);
    expect(cookies.get('account_access_token')).toContain('HttpOnly');
    expect(cookies.get('account_refresh_token')).toContain('HttpOnly');

    const hint = cookies.get('account_session');
    expect(hint).toStartWith('account_session=1');
    expect(hint).not.toContain('HttpOnly');
    expect(hint).toContain('Path=/');
  });

  test('login sets the account_session cookie', async () => {
    const { email } = await register();
    const response = await post('/auth/login', { body: { email, password: 'secret-password' } });
    expect(response.status).toBe(204);
    expect(setCookies(response).get('account_session')).toStartWith('account_session=1');
  });

  test('refreshToken without a refresh cookie is a 401 (not 422) and clears the hint', async () => {
    const response = await post('/auth/refreshToken');
    expect(response.status).toBe(401);
    expect(setCookies(response).get('account_session')).toContain('Max-Age=0');
  });

  test('logout clears the account_session cookie', async () => {
    const { response: registered } = await register();
    const accessToken = setCookies(registered).get('account_access_token')!.split(';')[0];

    const response = await post('/auth/logout', { cookie: accessToken });
    expect(response.status).toBe(204);
    expect(setCookies(response).get('account_session')).toContain('Max-Age=0');
  });
});

describe('AuthController sign-up setting', () => {
  const signUpEnabled = process.env.SIGNUP_ENABLED;
  afterEach(() => {
    process.env.SIGNUP_ENABLED = signUpEnabled;
  });

  test('registering is refused while sign-up is disabled', async () => {
    process.env.SIGNUP_ENABLED = 'false';
    const { email, response } = await register();
    expect(response.status).toBe(403);
    expect(setCookies(response).has('account_access_token')).toBe(false);
    expect(
      await post('/auth/login', { body: { email, password: 'secret-password' } }),
    ).toHaveProperty('status', 401);
  });
});
