import { type Note, useNoteMutations, useNotes } from '@client/api/notes';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useNotesState, useNotesStore } from '@client/features/notes/stores/notes';
import { getActiveTab, useTabs, useTabsStore } from '@client/stores/tabs';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  MenuDivider,
  MenuItem,
} from '@fluentui/react-components';
import {
  DeleteRegular,
  DocumentAddRegular,
  DocumentTextRegular,
  EditRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  OpenRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { OpenInNewWindowMenuItem } from '@client/components/Explorer/OpenInNewWindowMenuItem';
import {
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import { folderLabel, type TreeItemPosition } from '@client/components/Explorer/tree';
import { activeGuideLevel, isInFolder } from '@client/components/Explorer/paths';

const useStyles = makeStyles({
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

export interface NoteItemProps {
  item: Note & TreeItemPosition;
  onReveal?: () => void;
}

export function NoteItem({ item, onReveal }: NoteItemProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const inputClasses = useRenameInputStyles();
  const roomId = useRoomId();
  const notesStore = useNotesStore();
  const { data: notes } = useNotes(roomId);
  const { rename, remove } = useNoteMutations(roomId, {
    onRelocated: (from, to) => notesStore.getState().followPath(from, to),
  });
  const open = useNotesState((state) => state.openFolders.includes(item.path));
  const tabs = useTabsStore();
  const current = useTabs((state) => {
    const active = getActiveTab(state);
    return active?.kind === 'note' && active.id === item.id;
  });
  const selected = useNotesState((state) => state.selectedPath === item.path);
  const guideLevel = useNotesState((state) =>
    activeGuideLevel(item.path, state.selectedPath, state.openFolders),
  );
  const dropTarget = useNotesState((state) =>
    state.dropFolder ? isInFolder(item.path, state.dropFolder) : false,
  );

  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);

  const showError = (title: string) => (error: Error) =>
    showToast({ intent: 'error', title, text: error.message });

  // Enter and Escape both end up here via blur.
  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (!name || name === item.name) return;
    rename.mutate(
      { path: item.path, name },
      {
        onError: showError(
          item.isFolder ? t('notes.errors.rename.folder') : t('notes.errors.rename.note'),
        ),
      },
    );
  };

  const deleteItem = () => {
    remove.mutate(
      { path: item.path },
      {
        onSuccess: () => {
          setDeleteDialogOpen(false);
          const ids = new Set(
            (notes ?? [])
              .filter((note) => note.id && isInFolder(note.path, item.path))
              .map((note) => note.id),
          );
          tabs.getState().close((tab) => tab.kind === 'note' && ids.has(tab.id));
        },
        onError: showError(
          item.isFolder ? t('notes.errors.delete.folder') : t('notes.errors.delete.note'),
        ),
      },
    );
  };

  const openNote = (preview = false) => {
    if (item.id) tabs.getState().open('note', item.id, { preview, focus: !preview });
  };

  const handleClick = () => {
    if (onReveal && item.isFolder) {
      onReveal();
      return;
    }
    notesStore.getState().select(item.path);
    if (!item.isFolder) openNote(true);
  };

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    notesStore.getState().select(item.path);
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // Ignore keys bubbling up from the rename input or a menu opened from this row.
    if (event.target !== event.currentTarget) return;
    if (event.key === 'F2') setIsRenaming(true);
    else if (event.key === 'Delete') setDeleteDialogOpen(true);
    else if (event.key === 'Enter' && !item.isFolder) openNote();
    else return;
    event.preventDefault();
  };

  const folderIcon = open ? <FolderOpenRegular /> : <FolderRegular />;

  return (
    <>
      <TreeRow
        activeGuideLevel={guideLevel}
        ref={treeItemRef}
        value={item.path}
        stickyLabel={item.name}
        parentValue={onReveal ? undefined : (item.parentPath ?? undefined)}
        aria-posinset={item.siblingPos}
        aria-setsize={item.siblingCount}
        data-note-item={item.path}
        level={item.level}
        isFolder={!onReveal && item.isFolder}
        description={onReveal && folderLabel(item.parentPath)}
        open={open}
        current={current}
        icon={item.isFolder ? folderIcon : <DocumentTextRegular />}
        selected={selected}
        dropTarget={dropTarget}
        rowProps={{ draggable: !isRenaming && !onReveal }}
        onClick={handleClick}
        onDoubleClick={() => {
          if (!item.isFolder) openNote();
        }}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      >
        {isRenaming ? (
          <input
            className={inputClasses.input}
            type="text"
            ref={focusAndSelectNameInput}
            defaultValue={item.name}
            aria-label={
              item.isFolder
                ? t('notes.item.renameLabel.folder', { name: item.name })
                : t('notes.item.renameLabel.note', { name: item.name })
            }
            onClick={(event) => event.stopPropagation()}
            onBlur={(event) => commitRename(event.currentTarget.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') event.currentTarget.value = item.name;
              // Moving focus back to the row blurs the input, which commits the rename.
              if (event.key === 'Enter' || event.key === 'Escape') treeItemRef.current?.focus();
            }}
          />
        ) : (
          <span className={classes.name}>{item.name}</span>
        )}
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        {item.isFolder ? (
          <>
            <MenuItem
              icon={<DocumentAddRegular />}
              onClick={() => notesStore.getState().beginCreate('note', item.path)}
            >
              {t('notes.actions.newNote')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => notesStore.getState().beginCreate('folder', item.path)}
            >
              {t('notes.actions.newFolder')}
            </MenuItem>
          </>
        ) : (
          <MenuItem
            icon={<OpenRegular />}
            onClick={() => openNote()}
          >
            {t('notes.item.open')}
          </MenuItem>
        )}
        {!item.isFolder && item.id && (
          <>
            <MenuDivider />
            <OpenInNewWindowMenuItem
              kind="note"
              id={item.id}
            />
            <MenuDivider />
            <CopyLinkMenuItem
              kind="note"
              id={item.id}
            />
          </>
        )}
        {onReveal && (
          <MenuItem
            icon={<TextBulletListTreeRegular />}
            onClick={onReveal}
          >
            {t('explorer.reveal')}
          </MenuItem>
        )}
        <MenuDivider />
        <MenuItem
          icon={<EditRegular />}
          secondaryContent="F2"
          onClick={() => setIsRenaming(true)}
        >
          {t('common.rename')}
        </MenuItem>
        <MenuItem
          icon={<DeleteRegular />}
          secondaryContent="Del"
          onClick={() => setDeleteDialogOpen(true)}
        >
          {t('common.delete')}
        </MenuItem>
      </ContextMenu>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(_, data) => setDeleteDialogOpen(data.open)}
      >
        <DialogSurface>
          <DialogTitle>
            {item.isFolder
              ? t('notes.item.deleteDialog.title.folder')
              : t('notes.item.deleteDialog.title.note')}
          </DialogTitle>
          <DialogBody>
            <DialogContent>
              {item.isFolder
                ? t('notes.item.deleteDialog.body.folder', { name: item.name })
                : t('notes.item.deleteDialog.body.note', { name: item.name })}
            </DialogContent>
            <DialogActions>
              <Button
                appearance="primary"
                disabled={remove.isPending}
                onClick={deleteItem}
              >
                {t('common.delete')}
              </Button>
              <Button
                appearance="secondary"
                onClick={() => setDeleteDialogOpen(false)}
              >
                {t('common.cancel')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
