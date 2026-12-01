import { type Note, type NoteTree as NoteTreeData, useNoteTrees } from '@client/api/notes';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import {
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import type {
  ExplorerActions,
  ExplorerAdapter,
} from '@client/components/Explorer/core/useExplorerActions';
import { Explorer, ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import { getTargetFolder } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useNotesState } from '@client/features/notes/stores/notes';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  DocumentAddRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesExplorer } from '../hooks/useNotesExplorer';
import { LinkedMentions } from './LinkedMentions';

const NO_NOTES: Note[] = [];

const notesOf = (tree: NoteTreeData | undefined): Note[] =>
  tree?.entries.map((entry) => ({ ...entry, playerId: tree.playerId })) ?? NO_NOTES;

type Explorer = { adapter: ExplorerAdapter<Note>; actions: ExplorerActions<Note> };

function beginCreate({ adapter, actions }: Explorer, tree: string, kind: string) {
  const selected = actions.selected().filter((located) => located.tree === tree);
  const target = selected.length === 1 ? selected[0]?.item : undefined;
  adapter.store.getState().beginCreate({ tree, kind, parentPath: getTargetFolder(target) });
}

function CreateActions({
  explorer,
  tree,
  onBegin,
}: {
  explorer: Explorer;
  tree: string;
  onBegin?: () => void;
}) {
  const { t } = useTranslation();
  const begin = (kind: string) => {
    onBegin?.();
    beginCreate(explorer, tree, kind);
  };
  return (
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
    </>
  );
}

function OtherPlayerNotes({ tree, explorer }: { tree: NoteTreeData; explorer: Explorer }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const notes = notesOf(tree);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, tree.playerId, notes);

  return (
    <div
      {...drop}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ExplorerSection
        title={tree.playerName}
        open={open}
        onOpenChange={setOpen}
        menu={explorer.adapter.createKinds.map((kind) => (
          <MenuItem
            key={kind.kind}
            icon={kind.icon}
            onClick={() => {
              setOpen(true);
              explorer.adapter.store
                .getState()
                .beginCreate({ tree: tree.playerId, kind: kind.kind, parentPath: null });
            }}
          >
            {kind.label}
          </MenuItem>
        ))}
        actions={
          <CreateActions
            explorer={explorer}
            tree={tree.playerId}
            onBegin={() => setOpen(true)}
          />
        }
      >
        <FileExplorerTree
          adapter={explorer.adapter}
          actions={explorer.actions}
          tree={tree.playerId}
          items={notes}
          label={t('notes.ownerTree', { name: tree.playerName })}
        />
      </ExplorerSection>
    </div>
  );
}

export function NotesDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const explorer = useNotesExplorer();
  const { store } = explorer.adapter;
  const { data: me } = usePlayerProfile(roomId);
  const trees = useNoteTrees(roomId);
  const ownId = me?.id ?? '';
  const own = trees.data?.find((tree) => tree.playerId === ownId);
  const others = trees.data?.filter((tree) => tree.playerId !== ownId) ?? [];
  const notes = own ? notesOf(own) : NO_NOTES;
  const search = useNotesState((state) => state.search);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, ownId, notes);

  return (
    <Explorer
      {...drop}
      title={t('notes.drawer.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      actions={
        <>
          <CreateActions
            explorer={explorer}
            tree={ownId}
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
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
      footer={[
        ...others.map((tree) => (
          <OtherPlayerNotes
            key={tree.playerId}
            tree={tree}
            explorer={explorer}
          />
        )),
        <LinkedMentions key="linkedMentions" />,
      ]}
    >
      {trees.isError && <ExplorerMessage>{trees.error.message}</ExplorerMessage>}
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
