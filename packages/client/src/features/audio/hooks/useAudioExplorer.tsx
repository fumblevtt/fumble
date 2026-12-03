import { useAudioLibrary, useAudioMutations } from '@client/api/audio';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import {
  type ExplorerAdapter,
  useExplorerActions,
} from '@client/components/Explorer/core/useExplorerActions';
import { fileSafeName, uniqueName } from '@client/components/Explorer/tree';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowRepeatAllOffRegular,
  ArrowUploadRegular,
  ErrorCircleRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  MusicNote2Filled,
  MusicNote2Regular,
  StopRegular,
} from '@fluentui/react-icons';
import { type AudioAction, type AudioLibraryEntry, WebsocketEvents } from '@fumblevtt/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TrackPlayButton } from '../components/TrackPlayButton';
import { type AudioUpload, UploadProgressRing } from '../components/UploadProgressRing';
import { AUDIO_TREE, useAudioStore } from '../stores/audio';
import { useAudioEngineState } from './useRoomAudio';
import { formatTime, isPlaying } from '../utils/playback';
import { isAudioFile } from '@client/components/Explorer/files';

export const AUDIO_DRAG_TYPE = 'application/x-fumblevtt-audio-item';

const NO_ENTRIES: AudioLibraryEntry[] = [];
const UPLOAD_PREFIX = 'upload:';

const toPlaceholder = (upload: AudioUpload): AudioLibraryEntry => ({
  id: null,
  path: `${UPLOAD_PREFIX}${upload.id}`,
  parentPath: upload.parentPath,
  name: upload.name,
  isFolder: false,
  updatedAt: 0,
  track: null,
});

export function useAudioExplorer({
  chooseFiles,
}: {
  chooseFiles: (folder: string | null) => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { socket } = useRoomSocket();
  const store = useAudioStore();
  const { data: entries = NO_ENTRIES } = useAudioLibrary(roomId);
  const { tracks: statuses } = useAudioEngineState();
  const { upload, rename, move, remove, restore, createFolder } = useAudioMutations(roomId);
  const [uploads, setUploads] = useState<AudioUpload[]>([]);

  const visibleUploads = uploads.filter(
    (item) =>
      !entries.some((entry) => entry.parentPath === item.parentPath && entry.name === item.name),
  );
  const treeItems = [...entries, ...visibleUploads.map(toPlaceholder)];

  const control = (action: AudioAction) => socket.emit(WebsocketEvents.AUDIO_CONTROL, action);

  const updateUpload = (id: string, change: Partial<AudioUpload> | null) =>
    setUploads((current) =>
      change
        ? current.map((item) => (item.id === id ? { ...item, ...change } : item))
        : current.filter((item) => item.id !== id),
    );

  const uploadFiles = async (
    _tree: string,
    files: readonly File[],
    parentPath: string | null,
  ): Promise<AudioLibraryEntry[]> => {
    const taken = entries
      .filter((entry) => entry.parentPath === parentPath)
      .map((entry) => entry.name);
    const queued = files.map((file) => {
      const name = uniqueName(
        fileSafeName(file.name.replace(/\.[^.]*$/, ''), t('audio.untitled')),
        taken,
      );
      taken.push(name);
      return { file, upload: { id: crypto.randomUUID(), name, parentPath, progress: 0 } };
    });
    setUploads((current) => [...current, ...queued.map((item) => item.upload)]);
    const created: AudioLibraryEntry[] = [];
    for (const { file, upload: queuedUpload } of queued) {
      const { id, name } = queuedUpload;
      try {
        created.push(
          await upload.mutateAsync({
            file,
            name,
            parentPath,
            onProgress: (progress) => updateUpload(id, { progress }),
          }),
        );
      } catch (error) {
        showToast({
          intent: 'error',
          title: t('audio.errors.save'),
          text: error instanceof Error ? error.message : undefined,
        });
      }
      updateUpload(id, null);
    }
    return created;
  };

  const uploadOf = (item: AudioLibraryEntry) =>
    item.isFolder
      ? undefined
      : uploads.find(
          (entry) =>
            item.path === `${UPLOAD_PREFIX}${entry.id}` ||
            (entry.parentPath === item.parentPath && entry.name === item.name),
        );

  const adapter: ExplorerAdapter<AudioLibraryEntry> = {
    id: 'audio',
    store,
    items: entries.map((item) => ({ tree: AUDIO_TREE, item })),
    files: {
      rename: (_tree, item, name) => rename.mutateAsync({ path: item.path, name }),
      move: ({ item }, _tree, parentPath) => move.mutateAsync({ path: item.path, parentPath }),
      copy: () => Promise.reject(new Error('Audio tracks cannot be copied')),
      trash: (_tree, item) => remove.mutateAsync(item.path),
      restore: (_tree, trashId) => restore.mutateAsync(trashId),
    },
    create: (_tree, { name, parentPath }) => createFolder.mutateAsync({ name, parentPath }),
    createKinds: [
      {
        kind: 'folder',
        isFolder: true,
        label: t('audio.newFolder'),
        inputLabel: t('audio.newFolder'),
        icon: <FolderAddRegular />,
      },
    ],
    clipboard: ['cut'],
    crossTree: false,
    icon: (item, open) => {
      const uploading = uploadOf(item);
      if (uploading) {
        return (
          <UploadProgressRing
            name={item.name}
            progress={uploading.progress}
          />
        );
      }
      if (item.isFolder) return open ? <FolderOpenRegular /> : <FolderRegular />;
      const status = item.id ? statuses[item.id] : undefined;
      if (!item.track || status?.failed) {
        return (
          <ErrorCircleRegular
            aria-label={t(status?.failed ? 'audio.errors.playback' : 'audio.errors.track')}
          />
        );
      }
      return isPlaying(status) ? <MusicNote2Filled /> : <MusicNote2Regular />;
    },
    inert: (item) => item.path.startsWith(UPLOAD_PREFIX),
    acceptsFile: isAudioFile,
    description: (item) => (item.track?.duration ? formatTime(item.track.duration) : undefined),
    fixedDescription: true,
    emphasize: (item) => !!item.id && isPlaying(statuses[item.id]),
    openLabel: t('audio.play'),
    open: ({ item }, { preview }) => {
      if (preview || !item.id || !item.track) return;
      control([isPlaying(statuses[item.id]) ? 'pause' : 'play', item.id]);
    },
    dragData: (item) => (item.id ? { type: AUDIO_DRAG_TYPE, value: item.id } : null),
    RowExtras: TrackPlayButton,
    menuItems: (items) => {
      const [single] = items;
      if (items.length !== 1 || !single) return null;
      const { item } = single;
      if (item.isFolder) {
        return (
          <MenuItem
            icon={<ArrowUploadRegular />}
            onClick={() => chooseFiles(item.path)}
          >
            {t('audio.uploadHere')}
          </MenuItem>
        );
      }
      if (!item.id || !item.track) return null;
      const { id } = item;
      return (
        <>
          <MenuItem
            icon={<ArrowRepeatAllOffRegular />}
            onClick={() => control(['playOnce', id])}
          >
            {t('audio.playOnce')}
          </MenuItem>
          {statuses[id] && (
            <MenuItem
              icon={<StopRegular />}
              onClick={() => control(['stop', id])}
            >
              {t('audio.stop')}
            </MenuItem>
          )}
          <CopyLinkMenuItem
            kind="audio"
            id={id}
          />
        </>
      );
    },
    upload: uploadFiles,
  };

  return { adapter, actions: useExplorerActions(adapter), treeItems, control };
}
