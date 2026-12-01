import { useAudioLibrary, useAudioMutations } from '@client/api/audio';
import { queryKeys } from '@client/api/queryKeys';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import {
  Explorer,
  ExplorerMessage,
  ExplorerTree,
  revealTreeRow,
} from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  fileSafeName,
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  searchTreeItems,
  toggleItem,
  uniqueName,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { type AudioAction, type AudioLibraryEntry, WebsocketEvents } from '@fumblevtt/shared';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  ArrowUploadRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { type DragEvent, Fragment, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAudioEngineState } from '../hooks/useRoomAudio';
import { useAudioTreeState, useAudioTreeStore } from '../stores/audioTree';
import { AudioDeleteDialog } from './AudioDeleteDialog';
import { AudioFolderCreate } from './AudioFolderCreate';
import { AudioTreeItem } from './AudioTreeItem';
import { PlaybackSection } from './PlaybackSection';
import { type AudioUpload, AudioUploadRow } from './AudioUploadRow';

const AUDIO_ITEM_ATTRIBUTE = 'data-audio-item';

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

export function AudioDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { socket } = useRoomSocket();
  const audioTree = useAudioTreeStore();
  const { data, isSuccess, isError } = useAudioLibrary(roomId);
  const { upload, update, rename, move, remove } = useAudioMutations(roomId);
  const { tracks: statuses } = useAudioEngineState();
  const entries = data ?? [];
  const entriesByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const entriesById = new Map(entries.flatMap((entry) => (entry.id ? [[entry.id, entry]] : [])));
  const storedOpenFolders = useAudioTreeState((state) => state.openFolders);
  const openFolders = isSuccess
    ? storedOpenFolders.filter((path) => entriesByPath.has(path))
    : storedOpenFolders;
  const pendingFolder = useAudioTreeState((state) => state.pendingFolder);
  const isRootDropTarget = useAudioTreeState((state) => state.dropFolder === null);
  const search = useAudioTreeState((state) => state.search);
  const searching = isSearching(search);
  const treeRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFolder = useRef<string | null>(null);
  const [deleting, setDeleting] = useState<AudioLibraryEntry | null>(null);
  const [uploads, setUploads] = useState<AudioUpload[]>([]);
  const treeItems: (AudioLibraryEntry & { upload?: AudioUpload })[] = [
    ...entries,
    ...uploads
      .filter(
        (item) =>
          !entries.some(
            (entry) => entry.parentPath === item.parentPath && entry.name === item.name,
          ),
      )
      .map((item) => ({
        id: null,
        path: `upload:${item.id}`,
        parentPath: item.parentPath,
        name: item.name,
        isFolder: false,
        updatedAt: 0,
        track: null,
        upload: item,
      })),
  ];
  const results = searchTreeItems(treeItems, search);
  const updateUpload = (id: string, change: Partial<AudioUpload> | null) =>
    setUploads((current) =>
      change
        ? current.map((item) => (item.id === id ? { ...item, ...change } : item))
        : current.filter((item) => item.id !== id),
    );

  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message });

  const control = (action: AudioAction) => socket.emit(WebsocketEvents.AUDIO_CONTROL, action);

  const selectedFolder = () => {
    const { selectedPath } = audioTree.getState();
    return getTargetFolder(selectedPath ? entriesByPath.get(selectedPath) : undefined);
  };

  const uploadFiles = async (files: readonly File[], parentPath: string | null) => {
    const taken = entries
      .filter((entry) => entry.parentPath === parentPath)
      .map((entry) => entry.name);
    if (parentPath) audioTree.getState().openFolder(parentPath);
    const queued = files.map((file) => {
      const name = uniqueName(
        fileSafeName(file.name.replace(/\.[^.]*$/, ''), t('audio.untitled')),
        taken,
      );
      taken.push(name);
      return { file, upload: { id: crypto.randomUUID(), name, parentPath, progress: 0 } };
    });
    setUploads((current) => [...current, ...queued.map((item) => item.upload)]);
    for (const { file, upload: queuedUpload } of queued) {
      const { id, name } = queuedUpload;
      await upload
        .mutateAsync({
          file,
          name,
          parentPath,
          onProgress: (progress) => updateUpload(id, { progress }),
        })
        .catch(showError);
      updateUpload(id, null);
    }
  };

  const chooseFiles = (parentPath: string | null) => {
    uploadFolder.current = parentPath;
    fileInput.current?.click();
  };

  const folderAt = (target: EventTarget) => {
    const path =
      target instanceof Element
        ? target.closest(`[${AUDIO_ITEM_ATTRIBUTE}]`)?.getAttribute(AUDIO_ITEM_ATTRIBUTE)
        : null;
    return getTargetFolder(path ? entriesByPath.get(path) : undefined);
  };

  const reveal = (entry: AudioLibraryEntry) => {
    const state = audioTree.getState();
    const folder = entry.isFolder ? entry.path : entry.parentPath;
    if (folder) state.openFolder(folder);
    state.select(entry.path);
    state.setSearch('');
    revealTreeRow(treeRef.current, AUDIO_ITEM_ATTRIBUTE, entry.path);
  };

  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-audio-item',
    attribute: AUDIO_ITEM_ATTRIBUTE,
    items: entriesByPath,
    enabled: !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: canMoveInto,
    getState: audioTree.getState,
    onMove: (dragged, dropFolder) =>
      move.mutate(
        { path: dragged.path, parentPath: dropFolder },
        {
          onSuccess: (moved) => {
            const state = audioTree.getState();
            state.followPath(dragged.path, moved.path);
            if (dropFolder) state.openFolder(dropFolder);
            state.select(moved.path);
          },
          onError: showError,
        },
      ),
  });

  const itemActions = {
    onControl: control,
    onRename: (entry: AudioLibraryEntry, name: string) =>
      rename.mutate(
        { path: entry.path, name },
        {
          onSuccess: (renamed) => audioTree.getState().followPath(entry.path, renamed.path),
          onError: showError,
        },
      ),
    onDelete: setDeleting,
    onUpload: chooseFiles,
  };

  const uploadOf = (entry: AudioLibraryEntry) =>
    entry.isFolder
      ? undefined
      : uploads.find((item) => item.parentPath === entry.parentPath && item.name === entry.name);

  const deleteEntry = (entry: AudioLibraryEntry) =>
    remove.mutate(entry.path, {
      onSuccess: () => {
        audioTree.getState().select(null);
        setDeleting(null);
      },
      onError: showError,
    });

  return (
    <Explorer
      {...drag}
      onDragOver={(event) => {
        if (!hasFiles(event)) {
          drag.onDragOver(event);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        audioTree.getState().setDropFolder(folderAt(event.target));
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) {
          drag.onDrop(event);
          return;
        }
        event.preventDefault();
        audioTree.getState().setDropFolder(undefined);
        void uploadFiles([...event.dataTransfer.files], folderAt(event.target));
      }}
      title={t('audio.title')}
      search={search}
      onSearchChange={audioTree.getState().setSearch}
      topSection={
        <PlaybackSection
          entriesById={entriesById}
          statuses={statuses}
          onControl={control}
          onUpdate={(change) => update.mutate(change, { onError: showError })}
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
            onClick={() => audioTree.getState().beginCreateFolder(selectedFolder())}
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
            onClick={() => audioTree.getState().setOpenFolders(() => [])}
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
          void uploadFiles(files, uploadFolder.current);
        }}
      />
      <ExplorerTree
        ref={treeRef}
        label={t('audio.title')}
        openItems={openFolders}
        onOpenItemChange={(path, open) =>
          audioTree.getState().setOpenFolders((folders) => toggleItem(folders, path, open))
        }
        dropTarget={isRootDropTarget}
        noMatches={searching && !results.length}
        onDeselect={() => audioTree.getState().select(null)}
        rootMenu={
          <>
            <MenuItem
              icon={<ArrowUploadRegular />}
              onClick={() => chooseFiles(null)}
            >
              {t('audio.upload')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => audioTree.getState().beginCreateFolder(null)}
            >
              {t('audio.newFolder')}
            </MenuItem>
          </>
        }
      >
        {searching ? (
          results.map((item) =>
            item.upload ? (
              <AudioUploadRow
                key={item.path}
                item={item}
                upload={item.upload}
                searching
              />
            ) : (
              <AudioTreeItem
                key={item.path}
                item={item}
                status={item.id ? statuses[item.id] : undefined}
                uploadProgress={uploadOf(item)?.progress}
                {...itemActions}
                onReveal={() => reveal(item)}
              />
            ),
          )
        ) : (
          <>
            {pendingFolder?.parentPath === null && <AudioFolderCreate parentPath={null} />}
            {getVisibleTreeItems(treeItems, new Set(openFolders)).map((item) => (
              <Fragment key={item.path}>
                {item.upload ? (
                  <AudioUploadRow
                    item={item}
                    upload={item.upload}
                    searching={false}
                  />
                ) : (
                  <AudioTreeItem
                    item={item}
                    status={item.id ? statuses[item.id] : undefined}
                    uploadProgress={uploadOf(item)?.progress}
                    {...itemActions}
                  />
                )}
                {pendingFolder?.parentPath === item.path && (
                  <AudioFolderCreate parentPath={item.path} />
                )}
              </Fragment>
            ))}
          </>
        )}
      </ExplorerTree>
      {isError && <ExplorerMessage>{t('audio.errors.load')}</ExplorerMessage>}

      <AudioDeleteDialog
        entry={deleting}
        pending={remove.isPending}
        onDelete={deleteEntry}
        onClose={() => setDeleting(null)}
      />
    </Explorer>
  );
}
