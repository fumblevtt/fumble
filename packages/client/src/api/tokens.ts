import { mutationKeys } from '@client/api/mutationKeys';
import { responseData } from '@client/api/response';
import type { TokenTemplate } from '@fumblevtt/shared';
import { TAB_ID } from '@client/utils/tabId';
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
      const { trashId } = responseData(await tokensApi(roomId).delete({ path, tabId: TAB_ID }));
      if (!trashId) throw new Error('Not moved to the trash');
      return trashId;
    },
    onSettled: refresh,
  });
  const copy = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.copy,
    mutationFn: async (body: { path: string; parentPath: string | null }) =>
      responseData(
        await tokensApi(roomId).copy.post({ ...body, parentPath: body.parentPath ?? '/' }),
      ),
    onSettled: refresh,
  });
  const restore = useMutation({
    mutationKey: mutationKeys.room(roomId).tokens.restore,
    mutationFn: async (trashId: string) =>
      responseData(await tokensApi(roomId).restore.post({ trashId })),
    onSettled: refresh,
  });
  return { create, save, rename, move, remove, copy, restore };
}
