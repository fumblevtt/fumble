import { playerProfileQueryOptions } from '@client/api/player/useProfile';
import { queryClient } from '@client/lib/queryClient';
import { isRoomAdmin } from '@fumblevtt/shared';
import { redirect } from '@tanstack/react-router';

export async function requirePlayerProfile(roomId: string, { fresh = false } = {}) {
  const options = playerProfileQueryOptions(roomId);
  try {
    return await queryClient.query(fresh ? { ...options, staleTime: 0 } : options);
  } catch {
    throw redirect({ to: '/room/$id/join', params: { id: roomId } });
  }
}

export const validateSceneSearch = (search: Record<string, unknown>): { element?: string } =>
  typeof search.element === 'string' ? { element: search.element } : {};

export async function requireSceneAdmin(params: { id: string }, search: { element?: string }) {
  const profile = await requirePlayerProfile(params.id);
  if (!isRoomAdmin(profile.permission)) throw redirect({ to: '/room/$id', params, search });
}
