import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { playerClient } from '../clients/player';

export const useRoomUsers = (roomId: string) => useQuery(roomUsersQueryOptions(roomId));

export const roomUsersQueryOptions = (roomId: string) =>
  queryOptions({
    queryKey: queryKeys.room(roomId).users,
    queryFn: async () => responseData(await playerClient.rooms({ id: roomId }).users.get()),
  });
