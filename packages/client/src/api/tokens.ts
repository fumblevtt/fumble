import { mutationKeys } from '@client/api/mutationKeys';
import { apiError, responseData } from '@client/api/response';
import type { TokenTemplate } from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { useMutation, useQuery } from '@tanstack/react-query';
import { playerClient } from './clients/player';
import { queryKeys } from './queryKeys';

const tokensApi = (roomId: string) => playerClient.rooms({ id: roomId }).tokens;

export function useTokens(roomId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.room(roomId).tokens,
    queryFn: async () => responseData(await tokensApi(roomId).get()),
    enabled,
  });
}

export function useTokenMutations(roomId: string) {
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).tokens });
  const create = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.create,
    mutationFn: async (body: {
      name: string;
      parentPath: string | null;
      isFolder: boolean;
      token?: TokenTemplate;
    }) => responseData(await tokensApi(roomId).post(body)),
    onSettled: refresh,
  });
  const save = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.save,
    mutationFn: async ({ id, token }: { id: string; token: TokenTemplate }) =>
      responseData(await tokensApi(roomId)({ tokenId: id }).put(token)),
    onSettled: refresh,
  });
  const rename = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.rename,
    mutationFn: async (body: { path: string; name: string }) =>
      responseData(await tokensApi(roomId).rename.post(body)),
    onSettled: refresh,
  });
  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.move,
    mutationFn: async (body: { path: string; parentPath: string | null }) =>
      responseData(
        await tokensApi(roomId).move.post({ ...body, parentPath: body.parentPath ?? '/' }),
      ),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.remove,
    mutationFn: async (path: string) => {
      const { error } = await tokensApi(roomId).delete({ path });
      if (error) throw apiError(error);
    },
    onSettled: refresh,
  });
  return { create, save, rename, move, remove };
}
