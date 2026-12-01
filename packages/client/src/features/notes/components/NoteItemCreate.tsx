import { useNoteMutations, useNotes } from '@client/api/notes';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { type PendingNoteCreate, useNotesStore } from '@client/features/notes/stores/notes';
import { useTabsStore } from '@client/stores/tabs';
import { DocumentTextRegular, FolderRegular } from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { focusNameInput, TreeRow, useRenameInputStyles } from '@client/components/Explorer/TreeRow';
import { folderAncestry } from '@client/components/Explorer/paths';

export interface NoteItemCreateProps {
  pending: PendingNoteCreate;
}

export function NoteItemCreate({ pending }: NoteItemCreateProps) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const classes = useRenameInputStyles();
  const notesStore = useNotesStore();
  const tabs = useTabsStore();
  const { create } = useNoteMutations(roomId);
  const isFolder = pending.itemType === 'folder';

  const level = pending.parentPath ? folderAncestry(pending.parentPath).length + 1 : 1;
  const { data: notes } = useNotes(roomId);
  const siblingCount =
    notes?.filter(
      (item) => item.playerId === pending.playerId && item.parentPath === pending.parentPath,
    ).length ?? 0;

  // Enter and Escape both end up here via blur.
  const commit = (value: string) => {
    const name = value.trim();
    if (!name) {
      notesStore.getState().endCreate();
      return;
    }
    // The placeholder stays until the new item is in the tree, so nothing flickers.
    create.mutate(
      { name, parentPath: pending.parentPath, isFolder, playerId: pending.playerId },
      {
        onSuccess: (note) => {
          const state = notesStore.getState();
          state.endCreate();
          state.select({ playerId: pending.playerId, path: note.path });
          if (note.id) tabs.getState().open('note', note.id, { preview: false, focus: true });
        },
        onError: (error) => {
          notesStore.getState().endCreate();
          showToast({
            intent: 'error',
            title: isFolder ? t('notes.errors.create.folder') : t('notes.errors.create.note'),
            text: error.message,
          });
        },
      },
    );
  };

  return (
    <TreeRow
      value={isFolder ? 'tempFolder' : 'tempNote'}
      parentValue={pending.parentPath ?? undefined}
      aria-posinset={1}
      aria-setsize={siblingCount + 1}
      level={level}
      isFolder={isFolder}
      icon={isFolder ? <FolderRegular /> : <DocumentTextRegular />}
    >
      <input
        className={classes.input}
        ref={focusNameInput}
        type="text"
        aria-label={
          isFolder ? t('notes.create.nameLabel.folder') : t('notes.create.nameLabel.note')
        }
        disabled={create.isPending}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') event.currentTarget.value = '';
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
      />
    </TreeRow>
  );
}
