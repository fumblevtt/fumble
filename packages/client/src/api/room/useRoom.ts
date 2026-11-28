import { queryKeys } from '@client/api/queryKeys';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { playerClient } from '../clients/player';

export const useRoom = (roomId: string) => useQuery(roomQueryOptions(roomId));

export const roomQueryOptions = (roomId: string) =>
  queryOptions({
    queryKey: queryKeys.room(roomId).detail,
    queryFn: async () => {
      const response = await playerClient.rooms({ id: roomId }).get();
      // Empty data would be cached as if the room had loaded.
      if (response.error) throw new Error(`Room ${roomId} is not accessible (${response.status})`);
      return response.data;
    },
  });
