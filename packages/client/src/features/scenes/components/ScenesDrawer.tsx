import { useIsRoomAdmin } from '@client/api/permissions';
import { queryKeys } from '@client/api/queryKeys';
import { createScenesCollection, useSceneItems } from '@client/features/scenes/api/scenes';
import { Explorer, ExplorerTree, revealTreeRow } from '@client/components/Explorer/Explorer';
import {
  isSearching,
  pendingCreateIndex,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { isInFolder } from '@client/components/Explorer/paths';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import {
  canPasteInto,
  getCreateParentId,
  useSceneTree,
  useSceneTreeStore,
} from '@client/features/scenes/stores/sceneTree';
import { MenuDivider, MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  ClipboardPasteRegular,
  FolderAddRegular,
  ImageAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { useLiveQuery } from '@tanstack/react-db';
import { queryClient } from '@client/lib/queryClient';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { SceneItem } from './SceneItem';
import { SceneItemRename } from './SceneItemRename';
import {
  canMoveInto,
  type FlatSceneTreeItem,
  getTargetFolder,
  getVisibleSceneItems,
} from '../utils/scenesTree';
import { useSceneTreeMutations } from '../hooks/useSceneTreeMutations';
import { SceneAudioSection } from './SceneAudioSection';

export interface ScenesDrawerProps {
  activeSceneId?: string;
  sceneId?: string;
}

export function ScenesDrawer({ sceneId, activeSceneId }: ScenesDrawerProps) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const canEdit = useIsRoomAdmin(roomId);
  const sceneTree = useSceneTreeStore();
  const { move, paste } = useSceneTreeMutations();
  const scenesCollection = useMemo(() => createScenesCollection(roomId), [roomId]);
  const { data, isReady } = useLiveQuery((q) => q.from({ scene: scenesCollection }));
  const items = useSceneItems(roomId);
  const storedOpenFolders = useSceneTree((state) => state.openFolders);
  const openFolders = isReady
    ? storedOpenFolders.filter((id) => items.get(id)?.isFolder)
    : storedOpenFolders;
  const pendingCreate = useSceneTree((state) => state.pendingCreate);
  const isRootDropTarget = useSceneTree((state) => state.dropFolder === null);
  const canPasteIntoRoot = useSceneTree((state) => canPasteInto(state, items, null));
  const search = useSceneTree((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(data, search);
  const treeRef = useRef<HTMLDivElement>(null);
  const activePath = activeSceneId ? items.get(activeSceneId)?.path : undefined;
  const isActive = (item: FlatSceneTreeItem) =>
    item.isFolder
      ? activePath !== undefined && isInFolder(activePath, item.path)
      : item.id === activeSceneId;

  const visible = getVisibleSceneItems(data, new Set(openFolders));
  const pendingIndex = pendingCreate
    ? pendingCreateIndex(
        visible.map((item) => ({
          path: item.path,
          parentPath: item.parentId,
          isFolder: item.isFolder,
        })),
        { isFolder: pendingCreate.itemType === 'folder', parentPath: pendingCreate.parentId },
      )
    : -1;
  const pendingRow = pendingCreate && (
    <SceneItemRename
      key={`${pendingCreate.itemType}:${pendingCreate.parentId ?? 'root'}`}
      pending={pendingCreate}
    />
  );

  const beginCreate = (itemType: 'scene' | 'folder') => {
    const state = sceneTree.getState();
    state.beginCreate(itemType, getCreateParentId(state, items));
  };

  const reveal = (item: FlatSceneTreeItem) => {
    const state = sceneTree.getState();
    const folder = item.isFolder ? item.id : item.parentId;
    if (folder) state.openFolder(folder);
    state.select(item.id);
    state.setSearch('');
    revealTreeRow(treeRef.current, 'data-scene-item', item.id);
  };

  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-scene-item',
    attribute: 'data-scene-item',
    items,
    enabled: canEdit && !searching,
    getKey: (item) => item.id,
    getFolder: getTargetFolder,
    canMove: canMoveInto,
    getState: sceneTree.getState,
    onMove: (item, folderId) => move({ item, folderId }),
  });

  const sceneParentId = sceneId ? items.get(sceneId)?.parentId : undefined;
  useEffect(() => {
    if (!sceneId || sceneParentId === undefined) return;
    const state = sceneTree.getState();
    state.select(sceneId);
    if (sceneParentId) state.openFolder(sceneParentId);
    return revealTreeRow(treeRef.current, 'data-scene-item', sceneId, false);
  }, [sceneTree, sceneId, sceneParentId]);

  return (
    <Explorer
      {...drag}
      title={t('scenes.drawer.title')}
      search={search}
      onSearchChange={sceneTree.getState().setSearch}
      footer={
        canEdit && sceneId ? (
          <SceneAudioSection
            key="sceneAudio"
            sceneId={sceneId}
          />
        ) : undefined
      }
      actions={
        <>
          {canEdit && (
            <>
              <IconAction
                label={t('scenes.actions.newScene')}
                icon={<ImageAddRegular />}
                onClick={() => beginCreate('scene')}
              />
              <IconAction
                label={t('scenes.actions.newFolder')}
                icon={<FolderAddRegular />}
                onClick={() => beginCreate('folder')}
              />
            </>
          )}
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes })
            }
          />
          <IconAction
            label={t('scenes.actions.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => sceneTree.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      <ExplorerTree
        ref={treeRef}
        label={t('scenes.drawer.title')}
        openItems={openFolders}
        onOpenItemChange={(id, open) =>
          sceneTree.getState().setOpenFolders((folders) => toggleItem(folders, id, open))
        }
        dropTarget={isRootDropTarget}
        noMatches={searching && !results.length}
        onDeselect={() => sceneTree.getState().select(null)}
        rootMenu={
          canEdit && (
            <>
              <MenuItem
                icon={<ImageAddRegular />}
                onClick={() => sceneTree.getState().beginCreate('scene', null)}
              >
                {t('scenes.actions.newScene')}
              </MenuItem>
              <MenuItem
                icon={<FolderAddRegular />}
                onClick={() => sceneTree.getState().beginCreate('folder', null)}
              >
                {t('scenes.actions.newFolder')}
              </MenuItem>
              {canPasteIntoRoot && (
                <>
                  <MenuDivider />
                  <MenuItem
                    icon={<ClipboardPasteRegular />}
                    secondaryContent="Ctrl+V"
                    onClick={() => paste(null)}
                  >
                    {t('common.paste')}
                  </MenuItem>
                </>
              )}
            </>
          )
        }
      >
        {searching ? (
          results.map((item) => (
            <SceneItem
              key={item.id}
              item={item}
              current={item.id === sceneId}
              isActiveScene={isActive(item)}
              onReveal={() => reveal(item)}
            />
          ))
        ) : (
          <>
            {visible.map((item, index) => (
              <Fragment key={item.id}>
                {index === pendingIndex && pendingRow}
                <SceneItem
                  item={item}
                  current={item.id === sceneId}
                  isActiveScene={isActive(item)}
                />
              </Fragment>
            ))}
            {pendingIndex === visible.length && pendingRow}
          </>
        )}
      </ExplorerTree>
    </Explorer>
  );
}
