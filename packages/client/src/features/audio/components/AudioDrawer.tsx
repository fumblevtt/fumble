import { useAudioLibrary, useAudioMutations } from '@client/api/audio';
import { queryKeys } from '@client/api/queryKeys';
import {
  ExplorerDropOverlay,
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import {
  Explorer,
  ExplorerEmpty,
  ExplorerError,
  revealTreeRow,
} from '@client/components/Explorer/Explorer';
import { countMatches, getTargetFolder, isSearching } from '@client/components/Explorer/tree';
import { MenuItem } from '@fluentui/react-components';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { queryClient } from '@client/lib/queryClient';
import type { AudioLibraryEntry } from '@fumblevtt/shared';
import {
  ArrowClockwiseRegular,
  ArrowUploadRegular,
  FolderAddRegular,
  MusicNote2Regular,
  SearchRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAudioEngineState } from '../hooks/useRoomAudio';
import { useAudioExplorer } from '../hooks/useAudioExplorer';
import { AUDIO_TREE, useAudioState } from '../stores/audio';
import { PlaybackSection } from './PlaybackSection';

export function AudioDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFolder = useRef<string | null>(null);
  const chooseFiles = (folder: string | null) => {
    uploadFolder.current = folder;
    fileInput.current?.click();
  };
  const { adapter, actions, treeItems, control } = useAudioExplorer({ chooseFiles });
  const { store } = adapter;
  const { isError, isSuccess } = useAudioLibrary(roomId);
  const { update } = useAudioMutations(roomId);
  const { tracks: statuses } = useAudioEngineState();
  const search = useAudioState((state) => state.search);
  const creating = useAudioState((state) => state.pendingCreate !== null);
  const drop = useExplorerDropZone(adapter, actions, AUDIO_TREE, treeItems);
  const entriesById = new Map(
    adapter.items.flatMap(({ item }) => (item.id ? [[item.id, item]] : [])),
  );

  const selectedFolder = () => {
    const selected = actions.selected();
    return selected.length === 1 ? getTargetFolder(selected[0]?.item) : null;
  };

  const reveal = (entry: AudioLibraryEntry) => {
    const state = store.getState();
    const folder = entry.isFolder ? entry.path : entry.parentPath;
    if (folder) state.openFolder(AUDIO_TREE, folder);
    const key = itemKey(AUDIO_TREE, entry);
    state.select([key]);
    state.setSearch('');
    revealTreeRow(document.body, 'data-explorer-key', key);
  };

  const searching = isSearching(search);
  const matches = countMatches(
    adapter.items.map(({ item }) => item),
    search,
  );
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).audio });
  const newFolder = () =>
    store.getState().beginCreate({ tree: AUDIO_TREE, kind: 'folder', parentPath: null });

  return (
    <Explorer
      {...drop}
      id="audio"
      title={t('audio.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      resultCount={matches}
      libraryMenu={
        <>
          <MenuItem
            icon={<ArrowUploadRegular />}
            onClick={() => chooseFiles(null)}
          >
            {t('audio.upload')}
          </MenuItem>
          <MenuItem
            icon={<FolderAddRegular />}
            onClick={newFolder}
          >
            {t('audio.newFolder')}
          </MenuItem>
        </>
      }
      overlay={
        <ExplorerDropOverlay
          store={store}
          rootLabel={() => t('explorer.library')}
          describe={(count) => t('audio.drop.files', { count })}
          rejected={t('audio.drop.rejected')}
        />
      }
      topSection={
        <PlaybackSection
          entriesById={entriesById}
          statuses={statuses}
          onControl={control}
          onUpdate={(change) =>
            update.mutate(change, {
              onError: (error) =>
                showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message }),
            })
          }
          onReveal={reveal}
        />
      }
      actions={
        <>
          <IconAction
            label={t('audio.upload')}
            icon={<ArrowUploadRegular />}
            onClick={() => chooseFiles(selectedFolder())}
          />
          <IconAction
            label={t('audio.newFolder')}
            icon={<FolderAddRegular />}
            onClick={() =>
              store
                .getState()
                .beginCreate({ tree: AUDIO_TREE, kind: 'folder', parentPath: selectedFolder() })
            }
          />
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={refresh}
          />
          <IconAction
            label={t('audio.collapse')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept="audio/*"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = '';
          void actions.upload(AUDIO_TREE, files, uploadFolder.current);
        }}
      />
      {isError && (
        <ExplorerError
          message={t('audio.errors.load')}
          onRetry={refresh}
        />
      )}
      {isSuccess && !treeItems.length && !searching && !creating && (
        <ExplorerEmpty
          icon={<MusicNote2Regular />}
          title={t('audio.empty.title')}
          body={t('audio.empty.body')}
          cards={[
            {
              key: 'upload',
              icon: <ArrowUploadRegular />,
              label: t('audio.upload'),
              description: t('audio.empty.uploadHint'),
              onClick: () => chooseFiles(null),
            },
            {
              key: 'folder',
              icon: <FolderAddRegular />,
              label: t('audio.newFolder'),
              description: t('audio.empty.newFolderHint'),
              onClick: newFolder,
            },
          ]}
          drop={{
            title: t('audio.empty.dropTitle'),
            description: t('audio.empty.dropHint'),
            onChoose: () => chooseFiles(null),
          }}
        />
      )}
      {searching && matches === 0 && (
        <ExplorerEmpty
          icon={<SearchRegular />}
          title={t('audio.noResults', { query: search.trim() })}
          body={t('explorer.noResults.body')}
          links={[
            { label: t('explorer.clearSearch'), onClick: () => store.getState().setSearch('') },
          ]}
        />
      )}
      <FileExplorerTree
        adapter={adapter}
        actions={actions}
        tree={AUDIO_TREE}
        items={treeItems}
        label={t('audio.title')}
      />
    </Explorer>
  );
}
