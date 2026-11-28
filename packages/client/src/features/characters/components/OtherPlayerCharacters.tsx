import { folderAncestry, isInFolder } from '@client/components/Explorer/paths';
import { type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  type TreeItemPosition,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import {
  DROP_TARGET_BACKGROUND,
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import { useRoomId } from '@client/components/Room/RoomContext';
import { fetchSheetModule } from '@client/hooks/useSheetModule';
import { FlatTree, MenuItem } from '@fluentui/react-components';
import { ArrowUploadRegular, ClipboardPasteRegular, FolderAddRegular } from '@fluentui/react-icons';
import { Fragment, type KeyboardEvent, type MouseEvent, useRef, useState } from 'react';
import { type CharacterEntry, useCharacterMutations, useImportCharacter } from '../api/characters';
import { useIsShownCharacter, useOpenCharacter } from '../hooks/useOpenCharacter';
import { usePaste } from '../hooks/usePaste';
import {
  type PendingCreate,
  treeDragState,
  useCharacterTree,
  useCharacterTreeStore,
} from '../stores/characterTree';
import type { PasteTarget } from '../utils/clipboard';
import { CharacterContextMenu } from './CharacterContextMenu';
import { CharacterIcon } from './CharacterIcon';
import { CharacterItemCreate } from './CharacterItemCreate';
import { DeleteEntryDialog } from './DeleteEntryDialog';
import { NewCharacterMenuItems } from './NewCharacter';
import { useTranslation } from 'react-i18next';

const isShortcut = (event: KeyboardEvent, key: string) =>
  (event.ctrlKey || event.metaKey) &&
  !event.altKey &&
  !event.shiftKey &&
  event.key.toLowerCase() === key;

type CreateItem = (
  itemType: PendingCreate['itemType'],
  folder: string | null,
  moduleId?: string,
) => void;

export function OtherPlayerCharacters({
  playerId,
  playerName,
  entries,
}: {
  playerId: string;
  playerName: string;
  entries: readonly CharacterEntry[];
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const { move } = useCharacterMutations(roomId);
  const importCharacter = useImportCharacter(roomId, (moduleId) =>
    fetchSheetModule(roomId, moduleId),
  );
  const importInput = useRef<HTMLInputElement>(null);
  const pending = useCharacterTree((state) =>
    state.pendingCreate?.playerId === playerId ? state.pendingCreate : null,
  );
  const { canPaste, paste } = usePaste(roomId);
  // Re-renders the paste items when something is copied.
  useCharacterTree((state) => state.clipboard);
  const [open, setOpen] = useState(true);
  const isRootDropTarget = useCharacterTree(
    (state) => state.dropTarget?.playerId === playerId && state.dropTarget.folder === null,
  );
  // Tracks closed folders, so folders the player adds later show up open.
  const [closedFolders, setClosedFolders] = useState<ReadonlySet<string>>(new Set());
  const openFolders = entries
    .filter((entry) => entry.isFolder && !closedFolders.has(entry.path))
    .map((entry) => entry.path);
  const items = getVisibleTreeItems(entries, new Set(openFolders));
  const root = { playerId, folder: null };

  const openFolder = (folder: string) => {
    const ancestry = new Set(folderAncestry(folder));
    setClosedFolders((closed) => new Set([...closed].filter((path) => !ancestry.has(path))));
  };
  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-character-item',
    attribute: 'data-character-item',
    items: new Map(entries.map((entry) => [entry.path, { ...entry, playerId }])),
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: (item, folder) => item.playerId !== playerId || canMoveInto(item, folder),
    getState: () => treeDragState(store, playerId, openFolders, openFolder),
    onMove: (dragged, folder) =>
      move.mutate({
        path: dragged.path,
        parentPath: folder,
        fromPlayerId: dragged.playerId,
        toPlayerId: playerId,
      }),
  });

  const createItem: CreateItem = (itemType, folder, moduleId) => {
    if (folder) openFolder(folder);
    setOpen(true);
    store.getState().beginCreate({ itemType, parentPath: folder, playerId, moduleId });
  };
  const createHere = (parentPath: string | null) =>
    pending?.parentPath === parentPath && (
      <CharacterItemCreate
        key={`${pending.itemType}:${parentPath ?? 'root'}`}
        pending={pending}
        entries={entries}
      />
    );

  return (
    <div
      {...drag}
      className="flex min-h-0 flex-1 flex-col"
      style={isRootDropTarget ? { backgroundImage: DROP_TARGET_BACKGROUND } : undefined}
    >
      <ExplorerSection
        title={playerName}
        open={open}
        onOpenChange={setOpen}
        menu={
          <>
            <NewCharacterMenuItems
              onCreate={(moduleId) => createItem('character', null, moduleId)}
            />
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => createItem('folder', null)}
            >
              {t('characters.newFolder')}
            </MenuItem>
            <MenuItem
              icon={<ArrowUploadRegular />}
              onClick={() => importInput.current?.click()}
            >
              {t('characters.importMenu')}
            </MenuItem>
            {canPaste(root) && (
              <MenuItem
                icon={<ClipboardPasteRegular />}
                onClick={() => paste(root)}
              >
                {t('characters.paste')}
              </MenuItem>
            )}
          </>
        }
      >
        <input
          ref={importInput}
          type="file"
          accept=".json,application/json"
          multiple
          hidden
          onChange={(event) => {
            for (const file of event.currentTarget.files ?? []) {
              importCharacter.mutate({ file, parentPath: null, playerId });
            }
            // Lets the same file be picked again.
            event.currentTarget.value = '';
          }}
        />
        {items.length || pending ? (
          <FlatTree
            aria-label={t('characters.ownerTree', { name: playerName })}
            openItems={openFolders}
            onOpenChange={(_, data) =>
              setClosedFolders((closed) => {
                const next = new Set(closed);
                if (data.open) next.delete(String(data.value));
                else next.add(String(data.value));
                return next;
              })
            }
          >
            {createHere(null)}
            {items.map((entry) => (
              <Fragment key={entry.path}>
                <OtherPlayerItem
                  owner={{ playerId, name: playerName }}
                  entries={entries}
                  entry={entry}
                  open={openFolders.includes(entry.path)}
                  canPaste={canPaste}
                  paste={paste}
                  createItem={createItem}
                />
                {createHere(entry.path)}
              </Fragment>
            ))}
          </FlatTree>
        ) : (
          <ExplorerMessage>{t('characters.none')}</ExplorerMessage>
        )}
      </ExplorerSection>
    </div>
  );
}

function OtherPlayerItem({
  owner,
  entries,
  entry,
  open,
  canPaste,
  paste,
  createItem,
}: {
  owner: { playerId: string; name: string };
  entries: readonly CharacterEntry[];
  entry: CharacterEntry & TreeItemPosition;
  open: boolean;
  canPaste: (target: PasteTarget) => boolean;
  paste: (target: PasteTarget) => void;
  createItem: CreateItem;
}) {
  const { t } = useTranslation();
  const store = useCharacterTreeStore();
  const current = useIsShownCharacter(entry.id);
  const openCharacter = useOpenCharacter();
  const dropTarget = useCharacterTree(
    (state) =>
      state.dropTarget?.playerId === owner.playerId &&
      !!state.dropTarget.folder &&
      isInFolder(entry.path, state.dropTarget.folder),
  );
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const inputClasses = useRenameInputStyles();
  const treeItemRef = useRef<HTMLDivElement>(null);
  const { rename } = useCharacterMutations(useRoomId());
  const { playerId } = owner;
  const target = { playerId, folder: getTargetFolder(entry) };

  const openSheet = (preview = true) => {
    store.getState().select(null);
    openCharacter(entry, { preview });
  };
  const copy = () => store.getState().setClipboard({ action: 'copy', playerId, path: entry.path });
  const cut = () => store.getState().setClipboard({ action: 'cut', playerId, path: entry.path });

  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== entry.name) rename.mutate({ path: entry.path, name, playerId });
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'F2' && entry.isFolder) setIsRenaming(true);
    else if (isShortcut(event, 'x')) cut();
    else if (isShortcut(event, 'c')) copy();
    else if (isShortcut(event, 'v') && canPaste(target)) paste(target);
    else if (event.key === 'Enter' && !entry.isFolder) openSheet(false);
    else if (event.key === 'Delete') setDeleteDialogOpen(true);
    else return;
    event.preventDefault();
  };

  const handleContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <TreeRow
        ref={treeItemRef}
        value={entry.path}
        parentValue={entry.parentPath ?? undefined}
        level={entry.level}
        isFolder={entry.isFolder}
        open={open}
        aria-posinset={entry.siblingPos}
        aria-setsize={entry.siblingCount}
        icon={
          <CharacterIcon
            entry={entry}
            open={open}
          />
        }
        current={current}
        data-character-item={entry.path}
        dropTarget={dropTarget}
        rowProps={{
          draggable: !isRenaming,
          title: entry.disabled
            ? t('characters.disabled.text', { module: entry.moduleId ?? '?' })
            : undefined,
        }}
        onClick={() => openSheet()}
        onDoubleClick={() => openSheet(false)}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      >
        {isRenaming ? (
          <input
            className={inputClasses.input}
            type="text"
            ref={focusAndSelectNameInput}
            defaultValue={entry.name}
            aria-label={t('characters.renameFolder', { name: entry.name })}
            onClick={(event) => event.stopPropagation()}
            onBlur={(event) => commitRename(event.currentTarget.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') event.currentTarget.value = entry.name;
              if (event.key === 'Enter' || event.key === 'Escape') treeItemRef.current?.focus();
            }}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        )}
      </TreeRow>
      <CharacterContextMenu
        entry={entry}
        position={contextMenu}
        onClose={() => setContextMenu(null)}
        canManage
        canPaste={canPaste(target)}
        onOpen={() => openSheet(false)}
        onCreate={(itemType, moduleId) => createItem(itemType, entry.path, moduleId)}
        onClipboard={(action) => {
          if (action === 'cut') cut();
          else if (action === 'copy') copy();
          else paste(target);
        }}
        onDelete={() => setDeleteDialogOpen(true)}
        onRename={() => setIsRenaming(true)}
      />
      <DeleteEntryDialog
        item={entry}
        entries={entries}
        owner={owner}
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      />
    </>
  );
}
