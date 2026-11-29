import { type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { activeGuideLevel, isInFolder } from '@client/components/Explorer/paths';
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
import { useRoomId } from '@client/components/Room/RoomContext';
import { type KeyboardEvent, type MouseEvent, useRef, useState } from 'react';
import { type CharacterEntry, useCharacterMutations } from '../api/characters';
import { useIsShownCharacter, useOpenCharacter } from '../hooks/useOpenCharacter';
import { usePaste } from '../hooks/usePaste';
import {
  folderKey,
  openFoldersOf,
  useCharacterTree,
  useCharacterTreeStore,
} from '../stores/characterTree';
import { CharacterIcon } from './CharacterIcon';
import { DeleteEntryDialog } from './DeleteEntryDialog';
import { CharacterContextMenu, type ClipboardAction } from './CharacterContextMenu';
import { useCanManageCharacters } from './NewCharacter';
import { useTranslation } from 'react-i18next';

const CLIPBOARD_KEYS: Partial<Record<string, ClipboardAction>> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
};

export function CharacterItem({
  item,
  entries,
  playerId,
  ownerName,
  onReveal,
}: {
  item: CharacterEntry & TreeItemPosition;
  entries: ReadonlyMap<string, CharacterEntry>;
  playerId: string;
  ownerName?: string;
  onReveal?: () => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const inputClasses = useRenameInputStyles();
  const store = useCharacterTreeStore();
  const { rename } = useCharacterMutations(roomId);
  const { canPaste, paste } = usePaste(roomId);
  const canManage = useCanManageCharacters();
  const open = useCharacterTree((state) =>
    state.openFolders.includes(folderKey(playerId, item.path)),
  );
  const selected = useCharacterTree(
    (state) => state.selected?.playerId === playerId && state.selected.path === item.path,
  );
  const guideLevel = useCharacterTree((state) =>
    activeGuideLevel(
      item.path,
      state.selected?.playerId === playerId ? state.selected.path : null,
      openFoldersOf(state.openFolders, playerId),
    ),
  );
  const current = useIsShownCharacter(item.id);
  const openCharacter = useOpenCharacter();
  const cut = useCharacterTree(
    (state) =>
      state.clipboard?.action === 'cut' &&
      state.clipboard.playerId === playerId &&
      isInFolder(item.path, state.clipboard.path),
  );
  const dropTarget = useCharacterTree(
    (state) =>
      state.dropTarget?.playerId === playerId &&
      !!state.dropTarget?.folder &&
      isInFolder(item.path, state.dropTarget.folder),
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);
  const pasteTarget = { playerId, folder: getTargetFolder(item) };
  const canPasteHere = canManage && canPaste(pasteTarget);
  const hasMenu = canManage || !item.isFolder || !!onReveal;

  const openSheet = (preview = true) => openCharacter(item, { preview });

  const clipboard = (action: ClipboardAction) => {
    if (action === 'paste') paste(pasteTarget);
    else store.getState().setClipboard({ action, playerId, path: item.path });
  };

  // Enter and Escape both end up here via blur.
  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== item.name) rename.mutate({ path: item.path, name, playerId });
  };

  const handleClick = () => {
    if (onReveal && item.isFolder) return onReveal();
    store.getState().select({ playerId, path: item.path });
    openSheet();
  };

  const handleContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    if (!hasMenu) return;
    store.getState().select({ playerId, path: item.path });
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
        activeGuideLevel={guideLevel}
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

      <CharacterContextMenu
        entry={item}
        position={contextMenu}
        onClose={() => setContextMenu(null)}
        canManage={canManage}
        canPaste={canPasteHere}
        onOpen={() => openSheet(false)}
        onCreate={(itemType, moduleId) =>
          store.getState().beginCreate({ itemType, parentPath: item.path, playerId, moduleId })
        }
        onClipboard={clipboard}
        onDelete={() => setDeleteDialogOpen(true)}
        onRename={() => setIsRenaming(true)}
        onReveal={onReveal}
      />

      <DeleteEntryDialog
        item={item}
        entries={entries.values()}
        owner={ownerName === undefined ? undefined : { playerId, name: ownerName }}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      />
    </>
  );
}
