import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { isInFolder } from '@client/components/Explorer/paths';
import {
  folderLabel,
  getTargetFolder,
  type TreeItemPosition,
} from '@client/components/Explorer/tree';
import {
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuDivider, MenuItem } from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ClipboardPasteRegular,
  CopyRegular,
  CutRegular,
  DeleteRegular,
  EditRegular,
  FolderAddRegular,
  OpenRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { type KeyboardEvent, type MouseEvent, useRef, useState } from 'react';
import { type CharacterEntry, useCharacterMutations, useExportCharacter } from '../api/characters';
import { useIsShownCharacter, useOpenCharacter } from '../hooks/useOpenCharacter';
import { usePaste } from '../hooks/usePaste';
import { useCharacterTree, useCharacterTreeStore } from '../stores/characterTree';
import { CharacterIcon } from './CharacterIcon';
import { DeleteEntryDialog } from './DeleteEntryDialog';
import { NewCharacterMenuItems, useCanManageCharacters } from './NewCharacter';
import { useTranslation } from 'react-i18next';

const CLIPBOARD_KEYS: Partial<Record<string, 'cut' | 'copy' | 'paste'>> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
};

export function CharacterItem({
  item,
  entries,
  onReveal,
}: {
  item: CharacterEntry & TreeItemPosition;
  entries: ReadonlyMap<string, CharacterEntry>;
  onReveal?: () => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const inputClasses = useRenameInputStyles();
  const store = useCharacterTreeStore();
  const { rename } = useCharacterMutations(roomId);
  const exportCharacter = useExportCharacter(roomId);
  const { canPaste, paste } = usePaste(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const canManage = useCanManageCharacters();
  const open = useCharacterTree((state) => state.openFolders.includes(item.path));
  const selected = useCharacterTree((state) => state.selectedPath === item.path);
  const current = useIsShownCharacter(item.id);
  const openCharacter = useOpenCharacter();
  const cut = useCharacterTree(
    (state) => state.clipboard?.action === 'cut' && isInFolder(item.path, state.clipboard.path),
  );
  const dropTarget = useCharacterTree(
    (state) =>
      state.dropTarget?.playerId === me?.id &&
      !!state.dropTarget?.folder &&
      isInFolder(item.path, state.dropTarget.folder),
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);
  const pasteTarget = me && { playerId: me.id, folder: getTargetFolder(item) };
  const canPasteHere = canManage && !!pasteTarget && canPaste(pasteTarget);
  const hasMenu = canManage || !item.isFolder || !!onReveal;

  const openSheet = (preview = true) => openCharacter(item, { preview });

  const clipboard = (action: 'cut' | 'copy' | 'paste') => {
    if (!pasteTarget) return;
    if (action === 'paste') paste(pasteTarget);
    else store.getState().setClipboard({ action, playerId: pasteTarget.playerId, path: item.path });
  };

  // Enter and Escape both end up here via blur.
  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== item.name) rename.mutate({ path: item.path, name });
  };

  const handleClick = () => {
    if (onReveal && item.isFolder) return onReveal();
    store.getState().select(item.path);
    openSheet();
  };

  const handleContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    if (!hasMenu) return;
    store.getState().select(item.path);
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // Ignore keys bubbling up from the rename input or a menu opened from this row.
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' && !item.isFolder) {
      event.preventDefault();
      openSheet(false);
      return;
    }
    if (!canManage) return;
    const action =
      (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
        ? CLIPBOARD_KEYS[event.key.toLowerCase()]
        : undefined;
    if (event.key === 'F2' && item.isFolder) setIsRenaming(true);
    else if (event.key === 'Delete') setDeleteDialogOpen(true);
    else if (action && (action !== 'paste' || canPasteHere)) clipboard(action);
    else if (event.key === 'Escape' && store.getState().clipboard?.action === 'cut') {
      store.getState().setClipboard(null);
    } else return;
    event.preventDefault();
  };

  return (
    <>
      <TreeRow
        ref={treeItemRef}
        value={item.path}
        stickyLabel={item.name}
        parentValue={onReveal ? undefined : (item.parentPath ?? undefined)}
        aria-posinset={item.siblingPos}
        aria-setsize={item.siblingCount}
        data-character-item={item.path}
        level={item.level}
        isFolder={!onReveal && item.isFolder}
        description={onReveal && folderLabel(item.parentPath)}
        open={open}
        current={current}
        cut={cut}
        icon={
          <CharacterIcon
            entry={item}
            open={open}
          />
        }
        selected={selected}
        dropTarget={dropTarget}
        rowProps={{
          draggable: canManage && !isRenaming && !onReveal,
          title: item.disabled
            ? t('characters.disabled.text', { module: item.moduleId ?? '?' })
            : undefined,
        }}
        onClick={handleClick}
        onDoubleClick={() => openSheet(false)}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      >
        {isRenaming ? (
          <input
            className={inputClasses.input}
            type="text"
            ref={focusAndSelectNameInput}
            defaultValue={item.name}
            aria-label={t('characters.renameFolder', { name: item.name })}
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
          <span className="min-w-0 flex-1 truncate">{item.name}</span>
        )}
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        {item.isFolder ? (
          canManage && (
            <>
              <NewCharacterMenuItems
                onCreate={(moduleId) =>
                  store
                    .getState()
                    .beginCreate({ itemType: 'character', parentPath: item.path, moduleId })
                }
              />
              <MenuItem
                icon={<FolderAddRegular />}
                onClick={() =>
                  store.getState().beginCreate({ itemType: 'folder', parentPath: item.path })
                }
              >
                {t('characters.newFolder')}
              </MenuItem>
            </>
          )
        ) : (
          <>
            <MenuItem
              icon={<OpenRegular />}
              onClick={() => openSheet(false)}
            >
              {t('characters.open')}
            </MenuItem>
            <MenuItem
              icon={<ArrowDownloadRegular />}
              onClick={() => item.id && exportCharacter.mutate(item.id)}
            >
              {t('characters.export')}
            </MenuItem>
          </>
        )}
        {!item.isFolder && item.id && (
          <CopyLinkMenuItem
            kind="character"
            id={item.id}
          />
        )}
        {onReveal && (
          <MenuItem
            icon={<TextBulletListTreeRegular />}
            onClick={onReveal}
          >
            {t('characters.revealInTree')}
          </MenuItem>
        )}
        {canManage && (
          <>
            <MenuDivider />
            <MenuItem
              icon={<CutRegular />}
              secondaryContent={t('characters.shortcut.cut')}
              onClick={() => clipboard('cut')}
            >
              {t('characters.cut')}
            </MenuItem>
            <MenuItem
              icon={<CopyRegular />}
              secondaryContent={t('characters.shortcut.copy')}
              onClick={() => clipboard('copy')}
            >
              {t('characters.copy')}
            </MenuItem>
            {canPasteHere && (
              <MenuItem
                icon={<ClipboardPasteRegular />}
                secondaryContent={t('characters.shortcut.paste')}
                onClick={() => clipboard('paste')}
              >
                {t('characters.paste')}
              </MenuItem>
            )}
            <MenuDivider />
            {item.isFolder && (
              <MenuItem
                icon={<EditRegular />}
                secondaryContent="F2"
                onClick={() => setIsRenaming(true)}
              >
                {t('common.rename')}
              </MenuItem>
            )}
            <MenuItem
              icon={<DeleteRegular />}
              secondaryContent={t('characters.shortcut.delete')}
              onClick={() => setDeleteDialogOpen(true)}
            >
              {t('common.delete')}
            </MenuItem>
          </>
        )}
      </ContextMenu>

      <DeleteEntryDialog
        item={item}
        entries={entries.values()}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      />
    </>
  );
}
