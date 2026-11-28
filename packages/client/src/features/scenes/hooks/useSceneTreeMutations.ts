import { mutationKeys } from '@client/api/mutationKeys';
import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import {
  canPasteInto,
  getClipboardItem,
  useSceneTreeStore,
} from '@client/features/scenes/stores/sceneTree';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { FlatSceneTreeItem } from '../utils/scenesTree';

type Target = { item: FlatSceneTreeItem; folderId: string | null };

export function useSceneTreeMutations() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const sceneTree = useSceneTreeStore();
  const items = useSceneItems(roomId);
  const refreshScenes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes });

  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.move,
    mutationFn: async ({ item, folderId }: Target) => {
      const response = await playerClient
        .rooms({ id: roomId })
        .scenes.move.post({ path: item.path, parentPath: folderId ?? '/' });
      if (response.error) throw response.error;
    },
    onSuccess: (_, { item, folderId }) => {
      const movedId = item.isFolder ? `${folderId ?? ''}/${item.name}` : item.id;
      if (folderId) sceneTree.getState().openFolder(folderId);
      if (item.isFolder) sceneTree.getState().followFolder(item.path, movedId);
      sceneTree.getState().select(movedId);
    },
    onError: (error, { item }) =>
      showToast({
        intent: 'error',
        title: item.isFolder ? t('scenes.errors.move.folder') : t('scenes.errors.move.scene'),
        text: error.message,
      }),
    onSettled: refreshScenes,
  });

  const copy = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.copy,
    mutationFn: async ({ item, folderId }: Target) => {
      const response = await playerClient
        .rooms({ id: roomId })
        .scenes.copy.post({ path: item.path, parentPath: folderId ?? '/' });
      if (response.error) throw response.error;
    },
    onSuccess: (_, { folderId }) => {
      if (folderId) sceneTree.getState().openFolder(folderId);
    },
    onError: (error, { item }) =>
      showToast({
        intent: 'error',
        title: item.isFolder ? t('scenes.errors.paste.folder') : t('scenes.errors.paste.scene'),
        text: error.message,
      }),
    onSettled: refreshScenes,
  });

  const paste = (folderId: string | null) => {
    const state = sceneTree.getState();
    const item = getClipboardItem(state, items);
    if (!item || !canPasteInto(state, items, folderId)) return;
    if (state.clipboard?.action === 'copy') {
      copy.mutate({ item, folderId });
    } else {
      move.mutate({ item, folderId }, { onSuccess: () => sceneTree.getState().setClipboard(null) });
    }
  };

  return { move: move.mutate, paste };
}
