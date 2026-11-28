import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { accountClient } from '@client/api/clients/account';
import { playerClient } from '@client/api/clients/player';
import { responseData } from '@client/api/response';
import { queryClient } from '@client/lib/queryClient';
import { useMutation, useQuery } from '@tanstack/react-query';

export type ModuleSource = { url?: string; folder?: string };

export type ModuleChanges = { install: string[]; remove: string[] };

const modulesApi = (roomId: string) => playerClient.rooms({ id: roomId }).modules;
const accountModulesApi = (roomId: string) => accountClient.account.rooms({ id: roomId }).modules;

export const roomModulesQuery = (roomId: string) => ({
  queryKey: queryKeys.room(roomId).modules,
  queryFn: async () => responseData(await modulesApi(roomId).get()),
});

export type RoomModule = Awaited<
  ReturnType<ReturnType<typeof roomModulesQuery>['queryFn']>
>[number];

export function useRoomModules(roomId: string) {
  return useQuery(roomModulesQuery(roomId));
}

export function useKnownModules() {
  return useQuery({
    queryKey: queryKeys.moduleRegistry,
    queryFn: async () => responseData(await accountClient['module-registry'].get()),
    staleTime: Infinity,
  });
}

export type KnownModule = NonNullable<ReturnType<typeof useKnownModules>['data']>[number];

export type ModuleDownloads = {
  download: (source: ModuleSource) => Promise<ModuleDownload>;
  upload: (files: File[], paths: string[]) => Promise<ModuleDownload>;
  discard: (downloadIds: string[]) => Promise<void>;
  check?: (moduleId: string) => Promise<ModuleDownload | null>;
};

export const roomModuleDownloads = (roomId: string): ModuleDownloads => ({
  download: async (source) => responseData(await modulesApi(roomId).downloads.post(source)),
  upload: async (files, paths) =>
    responseData(await modulesApi(roomId).uploads.post({ files, paths: JSON.stringify(paths) })),
  discard: async (downloads) => {
    await modulesApi(roomId).downloads.delete({ downloads });
  },
  check: async (moduleId) =>
    responseData(await modulesApi(roomId)({ moduleId }).check.post()).download,
});

const accountDownloads = accountClient.account['module-downloads'];

export const accountModuleDownloads = (roomId?: string): ModuleDownloads => ({
  download: async (source) => responseData(await accountDownloads.post(source)),
  upload: async (files, paths) =>
    responseData(
      await accountClient.account['module-uploads'].post({ files, paths: JSON.stringify(paths) }),
    ),
  discard: async (downloads) => {
    await accountDownloads.delete({ downloads });
  },
  ...(roomId && {
    check: async (moduleId: string) =>
      responseData(await accountModulesApi(roomId)({ moduleId }).check.post()).download,
  }),
});

export type ModuleDownload = NonNullable<Awaited<ReturnType<typeof accountDownloads.post>>['data']>;

export function useModuleMutations(roomId: string) {
  const keys = mutationKeys.room(roomId).modules;
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).modules });
  const apply = useMutation({
    mutationKey: keys.apply,
    mutationFn: async (changes: ModuleChanges) =>
      responseData(await modulesApi(roomId).put(changes)),
    onSuccess: invalidate,
  });
  return { apply };
}

export function useAccountRoomModules(roomId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.account.roomModules(roomId ?? ''),
    queryFn: async () => {
      if (!roomId) return [];
      return responseData(await accountModulesApi(roomId).get());
    },
    enabled: !!roomId,
  });
}

export function useAccountModuleMutations() {
  const keys = mutationKeys.account.rooms.modules;
  const invalidate = (roomId: string) =>
    queryClient.invalidateQueries({ queryKey: queryKeys.account.roomModules(roomId) });
  const apply = useMutation({
    mutationKey: keys.apply,
    mutationFn: async ({ roomId, changes }: { roomId: string; changes: ModuleChanges }) =>
      responseData(await accountModulesApi(roomId).put(changes)),
    onSuccess: (_data, { roomId }) => invalidate(roomId),
  });
  return { apply };
}
