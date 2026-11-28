import { queryOptions, useQuery } from '@tanstack/react-query';
import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';

export const playerProfileQueryOptions = (roomId: string) =>
  queryOptions({
    queryKey: queryKeys.room(roomId).me,
    queryFn: async () => {
      return responseData(await playerClient.rooms({ id: roomId }).players.me.get());
    },
    staleTime: () => 10 * 60 * 1000,
  });

export const usePlayerProfile = (roomId: string) => useQuery(playerProfileQueryOptions(roomId));
