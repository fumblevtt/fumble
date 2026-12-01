import { useAudioLibrary, useAudioMutations } from '@client/api/audio';
import { queryKeys } from '@client/api/queryKeys';
import {
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import { Explorer, ExplorerMessage, revealTreeRow } from '@client/components/Explorer/Explorer';
import { getTargetFolder } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { queryClient } from '@client/lib/queryClient';
import type { AudioLibraryEntry } from '@fumblevtt/shared';
import {
  ArrowClockwiseRegular,
  ArrowUploadRegular,
  FolderAddRegular,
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
  const { isError } = useAudioLibrary(roomId);
  const { update } = useAudioMutations(roomId);
  const { tracks: statuses } = useAudioEngineState();
  const search = useAudioState((state) => state.search);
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

  return (
    <Explorer
      {...drop}
      title={t('audio.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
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
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).audio })
            }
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
      <FileExplorerTree
        adapter={adapter}
        actions={actions}
        tree={AUDIO_TREE}
        items={treeItems}
        label={t('audio.title')}
      />
      {isError && <ExplorerMessage>{t('audio.errors.load')}</ExplorerMessage>}
    </Explorer>
  );
}
