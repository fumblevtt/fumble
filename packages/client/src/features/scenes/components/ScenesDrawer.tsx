import { queryKeys } from '@client/api/queryKeys';
import { useScenes } from '@client/features/scenes/api/scenes';
import {
  Explorer,
  ExplorerEmpty,
  ExplorerError,
  revealTreeRow,
} from '@client/components/Explorer/Explorer';
import {
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import { countMatches, getTargetFolder, isSearching } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  FolderAddRegular,
  ImageAddRegular,
  ImageMultipleRegular,
  SearchRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useEffect } from 'react';
import { useStore } from 'zustand';
import { useTranslation } from 'react-i18next';
import { useScenesExplorer } from '../hooks/useScenesExplorer';
import { revealScene, SCENE_TREE } from '../stores/sceneTree';
import { SceneAudioSection } from './SceneAudioSection';

export interface ScenesDrawerProps {
  activeSceneId?: string;
  sceneId?: string;
}

export function ScenesDrawer({ sceneId, activeSceneId }: ScenesDrawerProps) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { adapter, actions } = useScenesExplorer({ sceneId, activeSceneId });
  const { store } = adapter;
  const { data: scenes = [], isSuccess, isError, error } = useScenes(roomId);
  const search = useStore(store, (state) => state.search);
  const creating = useStore(store, (state) => state.pendingCreate !== null);
  const drop = useExplorerDropZone(adapter, actions, SCENE_TREE, scenes);
  const searching = isSearching(search);
  const matches = countMatches(scenes, search);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes });

  const beginCreate = (kind: string) => {
    const selected = actions.selected();
    const target = selected.length === 1 ? selected[0]?.item : undefined;
    store.getState().beginCreate({ tree: SCENE_TREE, kind, parentPath: getTargetFolder(target) });
  };

  const current = scenes.find((scene) => scene.id === sceneId);
  const currentPath = current?.path;
  const currentParent = current?.parentPath ?? null;
  useEffect(() => {
    if (!sceneId || currentPath === undefined) return;
    const scene = { id: sceneId, path: currentPath, parentPath: currentParent };
    revealScene(store, scene);
    return revealTreeRow(document.body, 'data-explorer-key', itemKey(SCENE_TREE, scene), false);
  }, [store, sceneId, currentPath, currentParent]);

  const createCards = adapter.readOnly
    ? []
    : [
        {
          key: 'scene',
          icon: <ImageAddRegular />,
          label: t('scenes.empty.newScene'),
          description: t('scenes.empty.newSceneHint'),
          onClick: () => beginCreate('scene'),
        },
        {
          key: 'folder',
          icon: <FolderAddRegular />,
          label: t('scenes.empty.newFolder'),
          description: t('scenes.empty.newFolderHint'),
          onClick: () => beginCreate('folder'),
        },
      ];

  return (
    <Explorer
      {...drop}
      id="scenes"
      title={t('scenes.drawer.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      resultCount={matches}
      libraryMenu={
        adapter.readOnly
          ? undefined
          : adapter.createKinds.map((kind) => (
              <MenuItem
                key={kind.kind}
                icon={kind.icon}
                onClick={() => beginCreate(kind.kind)}
              >
                {kind.label}
              </MenuItem>
            ))
      }
      footer={
        !adapter.readOnly && sceneId ? (
          <SceneAudioSection
            key="sceneAudio"
            sceneId={sceneId}
          />
        ) : undefined
      }
      actions={
        <>
          {!adapter.readOnly && (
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
            onClick={refresh}
          />
          <IconAction
            label={t('scenes.actions.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      {isError && (
        <ExplorerError
          message={t('scenes.errors.load', { message: error.message })}
          onRetry={refresh}
        />
      )}
      {isSuccess && !scenes.length && !searching && !creating && (
        <ExplorerEmpty
          icon={<ImageMultipleRegular />}
          title={t('scenes.empty.title')}
          body={adapter.readOnly ? t('scenes.empty.readOnly') : t('scenes.empty.body')}
          cards={createCards}
        />
      )}
      {searching && matches === 0 && (
        <ExplorerEmpty
          icon={<SearchRegular />}
          title={t('scenes.noResults', { query: search.trim() })}
          body={t('explorer.noResults.body')}
          links={[
            { label: t('explorer.clearSearch'), onClick: () => store.getState().setSearch('') },
          ]}
        />
      )}
      <FileExplorerTree
        adapter={adapter}
        actions={actions}
        tree={SCENE_TREE}
        items={scenes}
        label={t('scenes.drawer.title')}
      />
    </Explorer>
  );
}
