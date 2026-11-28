import { type Note, useNoteMutations, useNotes } from '@client/api/notes';
import { queryKeys } from '@client/api/queryKeys';
import { Explorer, ExplorerTree, revealTreeRow } from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useNotesState, useNotesStore } from '@client/features/notes/stores/notes';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  DocumentAddRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { Fragment, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteItem } from './NoteItem';
import { NoteItemCreate } from './NoteItemCreate';

const NO_NOTES: Note[] = [];

export function NotesDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const notesStore = useNotesStore();
  const { move } = useNoteMutations(roomId, {
    onRelocated: (from, to) => notesStore.getState().followPath(from, to),
  });
  const { data: notes = NO_NOTES, isSuccess } = useNotes(roomId);
  const notesByPath = new Map(notes.map((note) => [note.path, note]));
  const storedOpenFolders = useNotesState((state) => state.openFolders);
  const openFolders = isSuccess
    ? storedOpenFolders.filter((path) => notesByPath.has(path))
    : storedOpenFolders;
  const pendingCreate = useNotesState((state) => state.pendingCreate);
  const isRootDropTarget = useNotesState((state) => state.dropFolder === null);
  const search = useNotesState((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(notes, search);
  const treeRef = useRef<HTMLDivElement>(null);

  const reveal = (note: Note) => {
    const state = notesStore.getState();
    const folder = note.isFolder ? note.path : note.parentPath;
    if (folder) state.openFolder(folder);
    state.select(note.path);
    state.setSearch('');
    revealTreeRow(treeRef.current, 'data-note-item', note.path);
  };

  const beginCreate = (itemType: 'note' | 'folder') => {
    const state = notesStore.getState();
    const selected = state.selectedPath ? notesByPath.get(state.selectedPath) : undefined;
    state.beginCreate(itemType, getTargetFolder(selected));
  };

  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-note-item',
    attribute: 'data-note-item',
    items: notesByPath,
    enabled: !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: canMoveInto,
    getState: notesStore.getState,
    onMove: (dragged, dropFolder) =>
      move.mutate(
        { path: dragged.path, parentPath: dropFolder },
        {
          onSuccess: (moved) => {
            const state = notesStore.getState();
            if (dropFolder) state.openFolder(dropFolder);
            state.select(moved.path);
          },
          onError: (error) =>
            showToast({
              intent: 'error',
              title: dragged.isFolder ? t('notes.errors.move.folder') : t('notes.errors.move.note'),
              text: error.message,
            }),
        },
      ),
  });

  return (
    <Explorer
      {...drag}
      title={t('notes.drawer.title')}
      search={search}
      onSearchChange={notesStore.getState().setSearch}
      actions={
        <>
          <IconAction
            label={t('notes.actions.newNote')}
            icon={<DocumentAddRegular />}
            onClick={() => beginCreate('note')}
          />
          <IconAction
            label={t('notes.actions.newFolder')}
            icon={<FolderAddRegular />}
            onClick={() => beginCreate('folder')}
          />
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).notes })
            }
          />
          <IconAction
            label={t('notes.actions.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => notesStore.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      <ExplorerTree
        ref={treeRef}
        label={t('notes.drawer.title')}
        openItems={openFolders}
        onOpenItemChange={(path, open) =>
          notesStore.getState().setOpenFolders((folders) => toggleItem(folders, path, open))
        }
        dropTarget={isRootDropTarget}
        noMatches={searching && !results.length}
        onDeselect={() => notesStore.getState().select(null)}
        rootMenu={
          <>
            <MenuItem
              icon={<DocumentAddRegular />}
              onClick={() => notesStore.getState().beginCreate('note', null)}
            >
              {t('notes.actions.newNote')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => notesStore.getState().beginCreate('folder', null)}
            >
              {t('notes.actions.newFolder')}
            </MenuItem>
          </>
        }
      >
        {searching ? (
          results.map((item) => (
            <NoteItem
              key={item.path}
              item={item}
              onReveal={() => reveal(item)}
            />
          ))
        ) : (
          <>
            {pendingCreate?.parentPath === null && (
              <NoteItemCreate
                key={`${pendingCreate.itemType}:root`}
                pending={pendingCreate}
              />
            )}
            {getVisibleTreeItems(notes, new Set(openFolders)).map((item) => (
              <Fragment key={item.path}>
                <NoteItem item={item} />
                {pendingCreate?.parentPath === item.path && (
                  <NoteItemCreate
                    key={`${pendingCreate.itemType}:${item.path}`}
                    pending={pendingCreate}
                  />
                )}
              </Fragment>
            ))}
          </>
        )}
      </ExplorerTree>
    </Explorer>
  );
}
