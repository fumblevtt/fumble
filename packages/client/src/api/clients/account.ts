import { treaty } from '@elysiajs/eden';
import type { WebAPI } from '@fumblevtt/server';
import { redirect } from '@tanstack/react-router';

const fetcher = ((input: URL | RequestInfo, init?: RequestInit) =>
  fetch(input, { ...init, credentials: 'include' })) as typeof fetch;

export function hasAccountSession() {
  return document.cookie.split('; ').some((cookie) => cookie.startsWith('account_session='));
}

export async function refreshAccountSession(): Promise<boolean> {
  if (!hasAccountSession()) return false;

  const response = await fetch(`${window.location.origin}/api/auth/refreshToken`, {
    method: 'POST',
    credentials: 'include',
  });
  return response.ok;
}

async function refreshAccessToken() {
  if (!(await refreshAccountSession())) throw redirect({ to: '/login' });
}

const CREDENTIAL_PATHS = ['/api/auth/login', '/api/auth/register'];

function isCredentialsRequest(input: URL | RequestInfo) {
  const url = new URL(input instanceof Request ? input.url : input, window.location.origin);
  return CREDENTIAL_PATHS.includes(url.pathname);
}

export const accountClient = treaty<WebAPI>(window.location.origin, {
  fetcher: (async (input, init) => {
    const response = await fetcher(input, init);
    // On credential requests, a 401 means wrong credentials, not an expired session.
    if (response.status !== 401 || isCredentialsRequest(input)) return response;

    await refreshAccessToken();

    return fetcher(input, init);
  }) as typeof fetch,
}).api;
