import { mutationKeys } from '@client/api/mutationKeys';
import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { type PendingCreate, useSceneTreeStore } from '@client/features/scenes/stores/sceneTree';
import { FolderRegular, ImageRegular } from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { focusNameInput, TreeRow, useRenameInputStyles } from '@client/components/Explorer/TreeRow';

export interface SceneItemRenameProps {
  pending: PendingCreate;
}

export function SceneItemRename({ pending }: SceneItemRenameProps) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const classes = useRenameInputStyles();
  const sceneTree = useSceneTreeStore();

  const items = useSceneItems(roomId);
  const level = pending.parentId ? (items.get(pending.parentId)?.level ?? 0) + 1 : 1;
  const siblingCount = [...items.values()].filter(
    (item) => item.parentId === pending.parentId,
  ).length;

  const createItem = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.create,
    mutationFn: async (name: string) => {
      const response = await playerClient.rooms({ id: roomId }).scenes.post({
        name,
        parentPath: pending.parentId ?? '/',
        isFolder: pending.itemType === 'folder',
      });
      if (response.error) throw response.error;
    },
    onSuccess: async () => {
      // Keep this placeholder until the new item is in the tree, so nothing flickers.
      await queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes });
      sceneTree.getState().endCreate();
    },
    onError: (error) =>
      showToast({
        intent: 'error',
        title:
          pending.itemType === 'folder'
            ? t('scenes.errors.create.folder')
            : t('scenes.errors.create.scene'),
        text: error.message,
      }),
  });

  // Enter and Escape both end up here via blur.
  const commit = (value: string) => {
    const name = value.trim();
    if (name) createItem.mutate(name);
    else sceneTree.getState().endCreate();
  };

  return (
    <TreeRow
      value={pending.itemType === 'folder' ? 'tempFolder' : 'tempScene'}
      parentValue={pending.parentId ?? undefined}
      aria-posinset={1}
      aria-setsize={siblingCount + 1}
      level={level}
      isFolder={pending.itemType === 'folder'}
      icon={pending.itemType === 'folder' ? <FolderRegular /> : <ImageRegular />}
    >
      <input
        className={classes.input}
        ref={focusNameInput}
        type="text"
        aria-label={
          pending.itemType === 'folder'
            ? t('scenes.create.nameLabel.folder')
            : t('scenes.create.nameLabel.scene')
        }
        disabled={createItem.isPending}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') e.currentTarget.value = '';
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
      />
    </TreeRow>
  );
}
