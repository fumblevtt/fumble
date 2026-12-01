import { type Note, type NoteTree as NoteTreeData, useNoteTrees } from '@client/api/notes';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import { Explorer, ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import { getTargetFolder } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useNotesState, useNotesStore } from '@client/features/notes/stores/notes';
import {
  ArrowClockwiseRegular,
  DocumentAddRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LinkedMentions } from './LinkedMentions';
import { NoteRootMenuItems, NoteTree, useNoteTreeDrag } from './NoteTree';

const NO_NOTES: Note[] = [];

const notesOf = (tree: NoteTreeData | undefined): Note[] =>
  tree?.entries.map((entry) => ({ ...entry, playerId: tree.playerId })) ?? NO_NOTES;

function OtherPlayerNotes({ tree }: { tree: NoteTreeData }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const notes = notesOf(tree);
  const drag = useNoteTreeDrag(tree.playerId, notes);
  const notesStore = useNotesStore();
  const beginCreate = (itemType: 'note' | 'folder') => {
    const state = notesStore.getState();
    const selected =
      state.selected?.playerId === tree.playerId
        ? notes.find((note) => note.path === state.selected?.path)
        : undefined;
    setOpen(true);
    state.beginCreate({
      itemType,
      parentPath: getTargetFolder(selected),
      playerId: tree.playerId,
    });
  };

  return (
    <div
      {...drag}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ExplorerSection
        title={tree.playerName}
        open={open}
        onOpenChange={setOpen}
        menu={<NoteRootMenuItems playerId={tree.playerId} />}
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
          </>
        }
      >
        <NoteTree
          playerId={tree.playerId}
          notes={notes}
          label={t('notes.ownerTree', { name: tree.playerName })}
        />
      </ExplorerSection>
    </div>
  );
}

export function NotesDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const notesStore = useNotesStore();
  const { data: me } = usePlayerProfile(roomId);
  const trees = useNoteTrees(roomId);
  const ownId = me?.id ?? '';
  const own = trees.data?.find((tree) => tree.playerId === ownId);
  const others = trees.data?.filter((tree) => tree.playerId !== ownId) ?? [];
  const notes = own ? notesOf(own) : NO_NOTES;
  const search = useNotesState((state) => state.search);
  const drag = useNoteTreeDrag(ownId, notes);

  const beginCreate = (itemType: 'note' | 'folder') => {
    const state = notesStore.getState();
    const selected =
      state.selected?.playerId === ownId
        ? notes.find((note) => note.path === state.selected?.path)
        : undefined;
    state.beginCreate({ itemType, parentPath: getTargetFolder(selected), playerId: ownId });
  };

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
      footer={[
        ...others.map((tree) => (
          <OtherPlayerNotes
            key={tree.playerId}
            tree={tree}
          />
        )),
        <LinkedMentions key="linkedMentions" />,
      ]}
    >
      {trees.isError && <ExplorerMessage>{trees.error.message}</ExplorerMessage>}
      <NoteTree
        playerId={ownId}
        notes={notes}
        label={t('notes.drawer.title')}
      />
    </Explorer>
  );
}
