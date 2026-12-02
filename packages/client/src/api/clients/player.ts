import { treaty } from '@elysiajs/eden';
import type { WebAPI } from '@fumblevtt/server';
import { refreshAccountSession } from './account';

const fetcher = ((input: URL | RequestInfo, init?: RequestInit) =>
  fetch(input, { ...init, credentials: 'include' })) as typeof fetch;

function getRoomIdFromRequest(input: URL | RequestInfo): string | undefined {
  const href = input instanceof Request ? input.url : input;
  const { pathname } = new URL(href, window.location.origin);
  return pathname.match(/^\/api\/rooms\/([^/]+)/)?.[1];
}

function isJoinRequest(input: URL | RequestInfo) {
  const href = input instanceof Request ? input.url : input;
  return /^\/api\/rooms\/[^/]+\/join$/.test(new URL(href, window.location.origin).pathname);
}

export async function refreshPlayerSession(roomId: string): Promise<boolean> {
  const response = await fetch(`${window.location.origin}/api/rooms/${roomId}/refreshToken`, {
    method: 'POST',
    credentials: 'include',
  });
  return response.ok;
}

export const playerClient = treaty<WebAPI>(window.location.origin, {
  fetcher: (async (input, init) => {
    const response = await fetcher(input, init);
    if (response.status !== 401) return response;

    // A join answers a wrong password with 401: refreshing a session would only send it again.
    const roomId = getRoomIdFromRequest(input);
    if (!roomId || isJoinRequest(input)) return response;

    const refreshed = (await refreshPlayerSession(roomId)) || (await refreshAccountSession());
    if (!refreshed) return response;

    return fetcher(input, init);
  }) as typeof fetch,
}).api;
