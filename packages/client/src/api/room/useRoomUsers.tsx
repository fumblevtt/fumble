import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { roomApi, type RoomScope } from './roomApi';

export const useRoomUsers = (roomId: string, scope: RoomScope = 'player') =>
  useQuery(roomUsersQueryOptions(roomId, scope));

export const roomUsersQueryOptions = (roomId: string, scope: RoomScope = 'player') =>
  queryOptions({
    queryKey: queryKeys.room(roomId).users,
    queryFn: async () => responseData(await roomApi(roomId, scope).users.get()),
  });
