import { type Note, useNoteMutations } from '@client/api/notes';
import { ExplorerTree, revealTreeRow } from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  pendingCreateIndex,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { folderKey, openFoldersOf } from '@client/components/Explorer/paths';
import { MenuItem } from '@fluentui/react-components';
import { DocumentAddRegular, FolderAddRegular } from '@fluentui/react-icons';
import { Fragment, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesState, useNotesStore } from '../stores/notes';
import { NoteItem } from './NoteItem';
import { NoteItemCreate } from './NoteItemCreate';

export function useNoteTreeDrag(playerId: string, notes: readonly Note[]) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useNotesStore();
  const { move } = useNoteMutations(roomId, {
    onRelocated: (owner, from, to) => store.getState().followPath(owner, from, to),
  });
  const searching = useNotesState((state) => isSearching(state.search));

  return useExplorerDrag({
    dataType: 'application/x-fumblevtt-note-item',
    attribute: 'data-note-item',
    items: new Map(notes.map((note) => [note.path, note])),
    enabled: !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: (item, folder) => item.playerId === playerId && canMoveInto(item, folder),
    getState: () => {
      const state = store.getState();
      return {
        dragged: state.dragged,
        dropFolder: state.dropTarget?.playerId === playerId ? state.dropTarget.folder : undefined,
        openFolders: openFoldersOf(state.openFolders, playerId),
        openFolder: (folder: string) => state.openFolder(playerId, folder),
        setDragged: state.setDragged,
        setDropFolder: (folder: string | null | undefined) =>
          state.setDropTarget(folder === undefined ? undefined : { playerId, folder }),
      };
    },
    onMove: (dragged, dropFolder) =>
      move.mutate(
        { playerId, path: dragged.path, parentPath: dropFolder },
        {
          onSuccess: (moved) => {
            const state = store.getState();
            if (dropFolder) state.openFolder(playerId, dropFolder);
            state.select({ playerId, path: moved.path });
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
}

export function NoteRootMenuItems({ playerId }: { playerId: string }) {
  const { t } = useTranslation();
  const store = useNotesStore();
  const begin = (itemType: 'note' | 'folder') =>
    store.getState().beginCreate({ itemType, parentPath: null, playerId });

  return (
    <>
      <MenuItem
        icon={<DocumentAddRegular />}
        onClick={() => begin('note')}
      >
        {t('notes.actions.newNote')}
      </MenuItem>
      <MenuItem
        icon={<FolderAddRegular />}
        onClick={() => begin('folder')}
      >
        {t('notes.actions.newFolder')}
      </MenuItem>
    </>
  );
}

export function NoteTree({
  playerId,
  notes,
  label,
}: {
  playerId: string;
  notes: readonly Note[];
  label: string;
}) {
  const store = useNotesStore();
  const treeRef = useRef<HTMLDivElement>(null);
  const byPath = new Set(notes.map((note) => note.path));
  const openFolders = openFoldersOf(
    useNotesState((state) => state.openFolders),
    playerId,
  ).filter((path) => byPath.has(path));
  const pendingCreate = useNotesState((state) =>
    state.pendingCreate?.playerId === playerId ? state.pendingCreate : null,
  );
  const isRootDropTarget = useNotesState(
    (state) => state.dropTarget?.playerId === playerId && state.dropTarget.folder === null,
  );
  const search = useNotesState((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(notes, search);

  const reveal = (note: Note) => {
    const state = store.getState();
    const folder = note.isFolder ? note.path : note.parentPath;
    if (folder) state.openFolder(playerId, folder);
    state.select({ playerId, path: note.path });
    state.setSearch('');
    revealTreeRow(treeRef.current, 'data-note-item', note.path);
  };

  const visible = getVisibleTreeItems(notes, new Set(openFolders));
  const pendingIndex = pendingCreate
    ? pendingCreateIndex(visible, {
        isFolder: pendingCreate.itemType === 'folder',
        parentPath: pendingCreate.parentPath,
      })
    : -1;
  const pendingRow = pendingCreate && (
    <NoteItemCreate
      key={`${pendingCreate.itemType}:${pendingCreate.parentPath ?? 'root'}`}
      pending={pendingCreate}
    />
  );

  return (
    <ExplorerTree
      ref={treeRef}
      label={label}
      openItems={openFolders}
      onOpenItemChange={(path, open) =>
        store
          .getState()
          .setOpenFolders((folders) => toggleItem(folders, folderKey(playerId, path), open))
      }
      dropTarget={isRootDropTarget}
      noMatches={searching && !results.length}
      onDeselect={() => store.getState().select(null)}
      rootMenu={<NoteRootMenuItems playerId={playerId} />}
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
          {visible.map((item, index) => (
            <Fragment key={item.path}>
              {index === pendingIndex && pendingRow}
              <NoteItem item={item} />
            </Fragment>
          ))}
          {pendingIndex === visible.length && pendingRow}
        </>
      )}
    </ExplorerTree>
  );
}
