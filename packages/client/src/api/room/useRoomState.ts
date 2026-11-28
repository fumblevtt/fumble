import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import { queryOptions, useQuery } from '@tanstack/react-query';

/** The scene the tab's connection is in, so the changes it gets apply to what it fetched. */
export const roomStateQueryOptions = (roomId: string, sceneId: string | null) =>
  queryOptions({
    queryKey: [...queryKeys.room(roomId).snapshot, sceneId],
    queryFn: async () =>
      responseData(
        await playerClient.rooms({ id: roomId }).state.get({ query: { sceneId: sceneId ?? '' } }),
      ),
    enabled: sceneId !== null,
    staleTime: 0,
  });

/** The scene's elements, files and settings, as the server holds them. */
export type RoomState = NonNullable<
  Awaited<ReturnType<NonNullable<ReturnType<typeof roomStateQueryOptions>['queryFn']>>>
>;

export function useRoomState(roomId: string, sceneId: string | null) {
  return useQuery(roomStateQueryOptions(roomId, sceneId));
}
