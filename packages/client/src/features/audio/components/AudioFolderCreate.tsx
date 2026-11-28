import { useAudioLibrary, useAudioMutations } from '@client/api/audio';
import { folderAncestry } from '@client/components/Explorer/paths';
import { uniqueName } from '@client/components/Explorer/tree';
import { focusNameInput, TreeRow, useRenameInputStyles } from '@client/components/Explorer/TreeRow';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { FolderRegular } from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAudioTreeStore } from '../stores/audioTree';

export function AudioFolderCreate({ parentPath }: { parentPath: string | null }) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const classes = useRenameInputStyles();
  const audioTree = useAudioTreeStore();
  const { data: entries } = useAudioLibrary(roomId);
  const { createFolder } = useAudioMutations(roomId);
  const finished = useRef(false);
  const siblings = entries?.filter((entry) => entry.parentPath === parentPath) ?? [];

  const commit = (value: string) => {
    if (finished.current) return;
    finished.current = true;
    const name =
      value.trim() ||
      uniqueName(
        t('audio.newFolder'),
        siblings.map((entry) => entry.name),
      );
    createFolder.mutate(
      { name, parentPath },
      {
        onSuccess: (folder) => {
          const state = audioTree.getState();
          state.endCreateFolder();
          state.select(folder.path);
        },
        onError: (error) => {
          audioTree.getState().endCreateFolder();
          showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message });
        },
      },
    );
  };

  return (
    <TreeRow
      value="pendingAudioFolder"
      parentValue={parentPath ?? undefined}
      aria-posinset={1}
      aria-setsize={siblings.length + 1}
      level={parentPath ? folderAncestry(parentPath).length + 1 : 1}
      isFolder
      icon={<FolderRegular />}
    >
      <input
        className={classes.input}
        ref={focusNameInput}
        type="text"
        placeholder={t('audio.newFolder')}
        aria-label={t('audio.newFolder')}
        disabled={createFolder.isPending}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') commit(event.currentTarget.value);
          if (event.key !== 'Escape') return;
          finished.current = true;
          audioTree.getState().endCreateFolder();
        }}
      />
    </TreeRow>
  );
}
