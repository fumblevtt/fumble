import { characterFileModule } from '@fumblevtt/sdk';
import {
  applyMergePatch,
  type CharacterUpdate,
  isJsonObject,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { playerClient } from '@client/api/clients/player';
import { mutationKeys } from '@client/api/mutationKeys';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import { apiError, responseData } from '@client/api/response';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { showToast } from '@client/components/Toast/toast.service';
import { fetchSheetModule } from '@client/hooks/useSheetModule';
import i18n from '@client/lib/i18n';
import { queryClient } from '@client/lib/queryClient';
import { useTabsStore } from '@client/stores/tabs';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getCharacterTreeStore } from '../stores/characterTree';
import { downloadJson, readJsonFile } from '../utils/jsonFile';

const charactersApi = (roomId: string) => playerClient.rooms({ id: roomId }).characters;

const showError = (title: string, error: Error) =>
  showToast({ intent: 'error', title, text: error.message });

export function useCharacterTrees(roomId: string) {
  return useQuery({
    queryKey: queryKeys.room(roomId).characters,
    queryFn: async () => responseData(await charactersApi(roomId).get()),
  });
}

export type CharacterTree = NonNullable<ReturnType<typeof useCharacterTrees>['data']>[number];
export type CharacterEntry = CharacterTree['entries'][number];

export const characterQueryOptions = (roomId: string, characterId: string) =>
  queryOptions({
    queryKey: queryKeys.room(roomId).character(characterId),
    queryFn: async () => responseData(await charactersApi(roomId)({ characterId }).get()),
    // Edits arrive over the socket; a refetch would replace typing not saved yet.
    staleTime: Infinity,
  });

export type CharacterDetail = Awaited<
  ReturnType<NonNullable<ReturnType<typeof characterQueryOptions>['queryFn']>>
>;

export function useCharacter(roomId: string, characterId: string) {
  return useQuery(characterQueryOptions(roomId, characterId));
}

export function useCharacterMutations(roomId: string) {
  const keys = mutationKeys.room(roomId).characters;
  const store = getCharacterTreeStore(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).characters });
  const relocated = (playerId: string, from: string, to: string) => {
    store.getState().followPath(playerId, from, to);
    store.getState().select({ playerId, path: to });
  };

  const create = useMutation({
    mutationKey: keys.create,
    mutationFn: async (body: {
      name: string;
      parentPath: string | null;
      isFolder?: boolean;
      moduleId?: string;
      data?: Record<string, unknown>;
      playerId?: string;
    }) => responseData(await charactersApi(roomId).post(body)),
    onError: (error, { isFolder }) =>
      showError(
        isFolder
          ? i18n.t('characters.error.createFolder')
          : i18n.t('characters.error.createCharacter'),
        error,
      ),
    onSettled: refresh,
  });

  const rename = useMutation({
    mutationKey: keys.rename,
    mutationFn: async (body: { path: string; name: string; playerId?: string }) =>
      responseData(await charactersApi(roomId).rename.post(body)),
    onSuccess: (entry, { path, playerId = me?.id }) => {
      if (playerId) relocated(playerId, path, entry.path);
    },
    onError: (error) => showError(i18n.t('characters.error.rename'), error),
    onSettled: refresh,
  });

  const move = useMutation({
    mutationKey: keys.move,
    mutationFn: async ({
      parentPath,
      ...body
    }: {
      path: string;
      parentPath: string | null;
      fromPlayerId?: string;
      toPlayerId?: string;
    }) =>
      responseData(
        await charactersApi(roomId).move.post({ ...body, parentPath: parentPath ?? '/' }),
      ),
    onSuccess: (entry, { path, parentPath, fromPlayerId = me?.id, toPlayerId = me?.id }) => {
      if (!toPlayerId) return;
      if (parentPath) store.getState().openFolder(toPlayerId, parentPath);
      if (fromPlayerId === toPlayerId) relocated(toPlayerId, path, entry.path);
      else store.getState().select({ playerId: toPlayerId, path: entry.path });
    },
    onError: (error) => showError(i18n.t('characters.error.move'), error),
    onSettled: refresh,
  });

  const copy = useMutation({
    mutationKey: keys.copy,
    mutationFn: async ({
      parentPath,
      ...body
    }: {
      path: string;
      parentPath: string | null;
      fromPlayerId?: string;
      toPlayerId?: string;
    }) =>
      responseData(
        await charactersApi(roomId).copy.post({ ...body, parentPath: parentPath ?? '/' }),
      ),
    onSuccess: (entry, { parentPath, toPlayerId = me?.id }) => {
      if (!toPlayerId) return;
      if (parentPath) store.getState().openFolder(toPlayerId, parentPath);
      store.getState().select({ playerId: toPlayerId, path: entry.path });
    },
    onError: (error) => showError(i18n.t('characters.error.paste'), error),
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationKey: keys.remove,
    mutationFn: async (body: { path: string; playerId?: string }) => {
      const { error } = await charactersApi(roomId).delete(body);
      if (error) throw apiError(error);
    },
    onError: (error) => showError(i18n.t('characters.error.delete'), error),
    onSettled: refresh,
  });

  return { create, rename, move, copy, remove };
}

export function useCharacterEvents(roomId: string) {
  const { socket } = useRoomSocket();
  useEffect(() => {
    const onUpdate = ({ id, patch }: CharacterUpdate) =>
      queryClient.setQueryData(characterQueryOptions(roomId, id).queryKey, (previous) => {
        const data = previous && applyMergePatch(previous.data, patch);
        return previous && isJsonObject(data) ? { ...previous, data } : previous;
      });
    socket.on(WebsocketEvents.CHARACTER_UPDATE, onUpdate);
    return () => {
      socket.off(WebsocketEvents.CHARACTER_UPDATE, onUpdate);
    };
  }, [roomId, socket]);
}

async function loadModule(roomId: string, moduleId: string) {
  const sheetModule = await fetchSheetModule(roomId, moduleId);
  if (!sheetModule) throw new Error(i18n.t('characters.error.moduleMissing', { module: moduleId }));
  return sheetModule;
}

export function useExportCharacter(roomId: string) {
  return useMutation({
    mutationFn: async (characterId: string) => {
      const character = await queryClient.fetchQuery(characterQueryOptions(roomId, characterId));
      if (!character.moduleId) throw new Error(i18n.t('characters.error.unreadableFile'));
      const sheetModule = await loadModule(roomId, character.moduleId);
      downloadJson(
        `${character.name}.json`,
        sheetModule.exportCharacter(character.moduleId, character.data),
      );
    },
    onError: (error) => showError(i18n.t('characters.error.export'), error),
  });
}

export function useImportCharacter(roomId: string) {
  const { create } = useCharacterMutations(roomId);
  const tabs = useTabsStore();
  return useMutation({
    mutationFn: async ({
      file,
      parentPath,
      playerId,
      moduleId: picked,
    }: {
      file: File;
      parentPath: string | null;
      playerId: string;
      moduleId: string;
    }) => {
      const content = await readJsonFile(file);
      const moduleId = characterFileModule(content) ?? picked;
      const sheetModule = await loadModule(roomId, moduleId);
      const raw = sheetModule.importCharacter(content);
      if (raw == null) throw new Error(i18n.t('characters.error.unknownFormat'));
      const data = sheetModule.parse(raw);
      if (!isJsonObject(data)) throw new Error(i18n.t('characters.error.unreadableFile'));
      const name = sheetModule.getName(data).trim() || file.name.replace(/\.json$/i, '');
      return create.mutateAsync({ name, parentPath, moduleId, data, playerId });
    },
    onSuccess: (entry, { playerId }) => {
      getCharacterTreeStore(roomId).getState().select({ playerId, path: entry.path });
      if (entry.id) tabs.getState().open('character', entry.id, { preview: false });
    },
    onError: (error) => showError(i18n.t('characters.error.import'), error),
  });
}
