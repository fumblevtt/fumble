import { type Note, type NoteTree as NoteTreeData, useNoteTrees } from '@client/api/notes';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import {
  ExplorerDropOverlay,
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import type {
  ExplorerActions,
  ExplorerAdapter,
} from '@client/components/Explorer/core/useExplorerActions';
import { Explorer, ExplorerEmpty, ExplorerError } from '@client/components/Explorer/Explorer';
import { PlayerTreeBlock, PlayerTreesSection } from '@client/components/Explorer/PlayerTrees';
import {
  countMatches,
  filterTreeItems,
  getTargetFolder,
  isSearching,
} from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useNotesState } from '@client/features/notes/stores/notes';
import { playerAvatarProps } from '@client/utils/userAppearance';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  DocumentAddRegular,
  FolderAddRegular,
  NotebookRegular,
  SearchRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesExplorer } from '../hooks/useNotesExplorer';
import { LinkedMentions } from './LinkedMentions';

const NO_NOTES: Note[] = [];
const NOTE_FILES = 'image/*,text/*,.md,.markdown,.txt,.json,.csv,.yaml,.yml';

const notesOf = (tree: NoteTreeData | undefined): Note[] =>
  tree?.entries.map((entry) => ({ ...entry, playerId: tree.playerId })) ?? NO_NOTES;

type Explorer = { adapter: ExplorerAdapter<Note>; actions: ExplorerActions<Note> };

function beginCreate({ adapter, actions }: Explorer, tree: string, kind: string) {
  const selected = actions.selected().filter((located) => located.tree === tree);
  const target = selected.length === 1 ? selected[0]?.item : undefined;
  adapter.store.getState().beginCreate({ tree, kind, parentPath: getTargetFolder(target) });
}

function OtherPlayerNotes({
  tree,
  explorer,
  search,
}: {
  tree: NoteTreeData;
  explorer: Explorer;
  search: string;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: users } = useRoomUsers(roomId);
  const notes = notesOf(tree);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, tree.playerId, notes);
  const count = isSearching(search)
    ? countMatches(notes, search)
    : notes.filter((note) => !note.isFolder).length;

  return (
    <PlayerTreeBlock
      name={tree.playerName}
      avatar={playerAvatarProps(users, tree.playerId, tree.playerName)}
      count={t('notes.count', { count })}
      empty={count === 0}
      searching={isSearching(search)}
      dropZone={drop}
      menu={explorer.adapter.createKinds.map((kind) => (
        <MenuItem
          key={kind.kind}
          icon={kind.icon}
          onClick={() =>
            explorer.adapter.store
              .getState()
              .beginCreate({ tree: tree.playerId, kind: kind.kind, parentPath: null })
          }
        >
          {kind.label}
        </MenuItem>
      ))}
    >
      <FileExplorerTree
        adapter={explorer.adapter}
        actions={explorer.actions}
        tree={tree.playerId}
        items={notes}
        label={t('notes.ownerTree', { name: tree.playerName })}
        levelOffset={1}
      />
    </PlayerTreeBlock>
  );
}

export function NotesDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const explorer = useNotesExplorer();
  const { store } = explorer.adapter;
  const { data: me } = usePlayerProfile(roomId);
  const trees = useNoteTrees(roomId);
  const fileInput = useRef<HTMLInputElement>(null);
  const ownId = me?.id ?? '';
  const own = trees.data?.find((tree) => tree.playerId === ownId);
  const others = trees.data?.filter((tree) => tree.playerId !== ownId) ?? [];
  const notes = own ? notesOf(own) : NO_NOTES;
  const search = useNotesState((state) => state.search);
  const creating = useNotesState((state) => state.pendingCreate !== null);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, ownId, notes);
  const searching = isSearching(search);
  const shownOthers = searching
    ? others.filter((tree) => filterTreeItems(notesOf(tree), search).length > 0)
    : others;
  const anyNotes = trees.data?.some((tree) => tree.entries.length > 0);
  const onlyOther = shownOthers.length === 1 ? shownOthers[0] : undefined;
  const dropOnOther = useExplorerDropZone(
    explorer.adapter,
    explorer.actions,
    onlyOther?.playerId ?? '',
    notesOf(onlyOther),
    !!onlyOther,
  );
  const matches =
    countMatches(notes, search) +
    others.reduce((sum, tree) => sum + countMatches(notesOf(tree), search), 0);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).notes });
  const begin = (kind: string) => beginCreate(explorer, ownId, kind);

  return (
    <Explorer
      {...drop}
      id="notes"
      title={t('notes.drawer.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      resultCount={matches}
      libraryMenu={explorer.adapter.createKinds.map((kind) => (
        <MenuItem
          key={kind.kind}
          icon={kind.icon}
          onClick={() => begin(kind.kind)}
        >
          {kind.label}
        </MenuItem>
      ))}
      overlay={
        <ExplorerDropOverlay
          store={store}
          rootLabel={(tree) =>
            tree === ownId
              ? t('explorer.library')
              : (others.find((other) => other.playerId === tree)?.playerName ?? '')
          }
          describe={(count) => t('notes.drop.files', { count })}
          rejected={t('notes.drop.rejected')}
        />
      }
      actions={
        <>
          <IconAction
            label={t('notes.actions.newNote')}
            icon={<DocumentAddRegular />}
            onClick={() => begin('note')}
          />
          <IconAction
            label={t('notes.actions.newFolder')}
            icon={<FolderAddRegular />}
            onClick={() => begin('folder')}
          />
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={refresh}
          />
          <IconAction
            label={t('notes.actions.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
      footer={[
        ...(shownOthers.length
          ? [
              <PlayerTreesSection
                key="players"
                title={t('notes.players')}
                searching={searching}
                dropZone={onlyOther ? dropOnOther : undefined}
              >
                {shownOthers.map((tree) => (
                  <OtherPlayerNotes
                    key={tree.playerId}
                    tree={tree}
                    explorer={explorer}
                    search={search}
                  />
                ))}
              </PlayerTreesSection>,
            ]
          : []),
        ...(anyNotes && !searching ? [<LinkedMentions key="linkedMentions" />] : []),
      ]}
    >
      <input
        ref={fileInput}
        type="file"
        accept={NOTE_FILES}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = '';
          void explorer.actions.upload(ownId, files, null);
        }}
      />
      {trees.isError && (
        <ExplorerError
          message={trees.error.message}
          onRetry={refresh}
        />
      )}
      {trees.isSuccess && !notes.length && !searching && !creating && (
        <ExplorerEmpty
          icon={<NotebookRegular />}
          title={t('notes.empty.title')}
          body={t('notes.empty.body')}
          cards={[
            {
              key: 'note',
              icon: <DocumentAddRegular />,
              label: t('notes.empty.newNote'),
              description: t('notes.empty.newNoteHint'),
              onClick: () => begin('note'),
            },
            {
              key: 'folder',
              icon: <FolderAddRegular />,
              label: t('notes.empty.newFolder'),
              description: t('notes.empty.newFolderHint'),
              onClick: () => begin('folder'),
            },
          ]}
          drop={{
            title: t('notes.empty.dropTitle'),
            description: t('notes.empty.dropHint'),
            onChoose: () => fileInput.current?.click(),
          }}
        />
      )}
      {searching && matches === 0 && (
        <ExplorerEmpty
          icon={<SearchRegular />}
          title={t('notes.noResults', { query: search.trim() })}
          body={t('notes.noResultsBody', { count: others.length + 1 })}
          links={[
            { label: t('explorer.clearSearch'), onClick: () => store.getState().setSearch('') },
          ]}
        />
      )}
      <FileExplorerTree
        adapter={explorer.adapter}
        actions={explorer.actions}
        tree={ownId}
        items={notes}
        label={t('notes.drawer.title')}
      />
    </Explorer>
  );
}
