import {
  cachedNotes,
  type Note,
  useNoteBacklinks,
  useNoteMutations,
  useNotes,
} from '@client/api/notes';
import type { Located } from '@client/components/Explorer/core/logic';
import {
  type ExplorerAdapter,
  useExplorerActions,
} from '@client/components/Explorer/core/useExplorerActions';
import { isNoteFile } from '@client/components/Explorer/files';
import { isInFolder } from '@client/components/Explorer/paths';
import { useDialog } from '@client/components/Dialog/DialogProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { getActiveTab, useTabs, useTabsStore } from '@client/stores/tabs';
import { showToast } from '@client/components/Toast/toast.service';
import { isNoteImage, isNoteMarkdown } from '@fumblevtt/shared';
import {
  CodeRegular,
  DocumentAddRegular,
  DocumentTextRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  ImageRegular,
} from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { OrphanAttachmentsDialog } from '../components/OrphanAttachmentsDialog';
import { useNotesStore } from '../stores/notes';
import { droppedImageName } from '../utils/noteAttachments';
import { noteLabel } from '../utils/notesTree';

const NO_NOTES: Note[] = [];

const uploadName = (file: File) =>
  file.type.startsWith('image/') ? droppedImageName(file) : file.name;

function EmbeddedBy({ note }: { note: Note }) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: embeddedBy = [] } = useNoteBacklinks(roomId, note.id ?? '', {
    enabled: !!note.id,
  });
  if (!embeddedBy.length) return null;
  return (
    <>
      <p>{t('notes.item.deleteDialog.embeddedBy', { count: embeddedBy.length })}</p>
      <ul>
        {embeddedBy.map((source) => (
          <li key={source.id}>{source.name}</li>
        ))}
      </ul>
    </>
  );
}

export function useNotesExplorer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useNotesStore();
  const tabs = useTabsStore();
  const { openDialog } = useDialog();
  const { data: notes = NO_NOTES } = useNotes(roomId);
  const mutations = useNoteMutations(roomId);
  const orphans = useRef<Note[]>([]);
  const currentId = useTabs((state) => {
    const active = getActiveTab(state);
    return active?.kind === 'note' ? active.id : null;
  });

  const closeTabsWithin = (playerId: string, item: Note) => {
    const ids = new Set([
      item.id,
      ...cachedNotes(roomId)
        .filter((note) => note.playerId === playerId && isInFolder(note.path, item.path))
        .map((note) => note.id),
    ]);
    tabs.getState().close((tab) => tab.kind === 'note' && ids.has(tab.id));
  };

  const adapter: ExplorerAdapter<Note> = {
    id: 'note',
    store,
    items: notes.map((note) => ({ tree: note.playerId, item: note })),
    files: {
      rename: (tree, item, name) =>
        mutations.rename.mutateAsync({ playerId: tree, path: item.path, name }),
      move: (from, tree, parentPath) =>
        mutations.move.mutateAsync({
          playerId: from.tree,
          path: from.item.path,
          parentPath,
          targetPlayerId: tree,
        }),
      copy: (from, tree, parentPath) =>
        mutations.copy.mutateAsync({
          playerId: from.tree,
          path: from.item.path,
          parentPath,
          targetPlayerId: tree,
        }),
      trash: async (tree, item) => {
        const result = await mutations.remove.mutateAsync({ playerId: tree, path: item.path });
        closeTabsWithin(tree, item);
        orphans.current.push(...result.orphans);
        return result.trashId;
      },
      restore: (tree, trashId) => mutations.restore.mutateAsync({ playerId: tree, trashId }),
    },
    create: (tree, { name, parentPath, kind }) =>
      mutations.create.mutateAsync({
        name,
        parentPath,
        isFolder: kind === 'folder',
        playerId: tree,
      }),
    createKinds: [
      {
        kind: 'note',
        isFolder: false,
        label: t('notes.actions.newNote'),
        inputLabel: t('notes.create.nameLabel.note'),
        icon: <DocumentAddRegular />,
      },
      {
        kind: 'folder',
        isFolder: true,
        label: t('notes.actions.newFolder'),
        inputLabel: t('notes.create.nameLabel.folder'),
        icon: <FolderAddRegular />,
      },
    ],
    upload: async (tree, files, folder) => {
      const results = await Promise.allSettled(
        files.map((file) =>
          mutations.upload.mutateAsync({
            playerId: tree,
            name: uploadName(file),
            file,
            parentPath: folder ?? '/',
          }),
        ),
      );
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') return;
        showToast({
          intent: 'error',
          title: t('notes.attachments.errors.upload', { name: files[index]?.name }),
          text: result.reason instanceof Error ? result.reason.message : undefined,
        });
      });
      return results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    },
    acceptsFile: isNoteFile,
    clipboard: ['cut', 'copy'],
    crossTree: true,
    linkKind: 'note',
    currentId,
    icon: (item, open) =>
      item.isFolder ? (
        open ? (
          <FolderOpenRegular />
        ) : (
          <FolderRegular />
        )
      ) : isNoteImage(item.path) ? (
        <ImageRegular />
      ) : isNoteMarkdown(item.path) ? (
        <DocumentTextRegular />
      ) : (
        <CodeRegular />
      ),
    label: noteLabel,
    open: ({ item }, { preview }) => {
      if (item.id) tabs.getState().open('note', item.id, { preview, focus: !preview });
    },
    deleteDetails: (items) =>
      items.length === 1 && items[0] && isNoteImage(items[0].item.path) ? (
        <EmbeddedBy note={items[0].item} />
      ) : null,
    afterDelete: async () => {
      const unused = orphans.current;
      orphans.current = [];
      if (!unused.length) return [];
      const confirmed = await openDialog(OrphanAttachmentsDialog, { names: unused.map(noteLabel) });
      return confirmed ? unused.map((item): Located<Note> => ({ tree: item.playerId, item })) : [];
    },
  };

  return { adapter, actions: useExplorerActions(adapter) };
}
