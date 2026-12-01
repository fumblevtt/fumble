import { ExplorerMessage, ExplorerTree, revealTreeRow } from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  pendingCreateIndex,
  isSearching,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuItem } from '@fluentui/react-components';
import { ArrowUploadRegular, ClipboardPasteRegular, FolderAddRegular } from '@fluentui/react-icons';
import { Fragment, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type CharacterEntry,
  useCharacterMutations,
  useCharacterTrees,
  useImportCharacter,
} from '../api/characters';
import { usePaste } from '../hooks/usePaste';
import {
  folderKey,
  openFoldersOf,
  treeDragState,
  useCharacterTree,
  useCharacterTreeStore,
} from '../stores/characterTree';
import { CharacterItem } from './CharacterItem';
import { CharacterItemCreate } from './CharacterItemCreate';
import { ModuleMenuItems, NewCharacterMenuItems, useCanManageCharacters } from './NewCharacter';

export function useCharacterImport(playerId: string) {
  const roomId = useRoomId();
  const importCharacter = useImportCharacter(roomId);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef({ parentPath: null as string | null, moduleId: '' });

  const choose = (parentPath: string | null, moduleId: string) => {
    target.current = { parentPath, moduleId };
    input.current?.click();
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept=".json,application/json"
      multiple
      hidden
      onChange={(event) => {
        for (const file of event.currentTarget.files ?? []) {
          importCharacter.mutate({ file, ...target.current, playerId });
        }
        event.currentTarget.value = '';
      }}
    />
  );

  return { choose, fileInput };
}

export function useCharacterTreeDrag(playerId: string, entries: readonly CharacterEntry[]) {
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const { move } = useCharacterMutations(roomId);
  const canManage = useCanManageCharacters();
  const searching = useCharacterTree((state) => isSearching(state.search));

  return useExplorerDrag({
    dataType: 'application/x-fumblevtt-character-item',
    attribute: 'data-character-item',
    items: new Map(entries.map((entry) => [entry.path, { ...entry, playerId }])),
    enabled: canManage && !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: (item, folder) => item.playerId !== playerId || canMoveInto(item, folder),
    getState: () => {
      const state = store.getState();
      return treeDragState(store, playerId, openFoldersOf(state.openFolders, playerId), (folder) =>
        state.openFolder(playerId, folder),
      );
    },
    onMove: (dragged, folder) =>
      move.mutate({
        path: dragged.path,
        parentPath: folder,
        fromPlayerId: dragged.playerId,
        toPlayerId: playerId,
      }),
  });
}

export function CharacterRootMenuItems({
  playerId,
  onImport,
}: {
  playerId: string;
  onImport: (moduleId: string) => void;
}) {
  const { t } = useTranslation();
  const store = useCharacterTreeStore();
  const { canPaste, paste } = usePaste(useRoomId());
  useCharacterTree((state) => state.clipboard);
  const root = { playerId, folder: null };

  return (
    <>
      <NewCharacterMenuItems
        onCreate={(moduleId) =>
          store
            .getState()
            .beginCreate({ itemType: 'character', parentPath: null, playerId, moduleId })
        }
      />
      <MenuItem
        icon={<FolderAddRegular />}
        onClick={() =>
          store.getState().beginCreate({ itemType: 'folder', parentPath: null, playerId })
        }
      >
        {t('characters.newFolder')}
      </MenuItem>
      <ModuleMenuItems
        icon={<ArrowUploadRegular />}
        label={t('characters.importMenu')}
        labelOf={(module) => t('characters.importMenuOf', { module })}
        onPick={onImport}
      />
      {canPaste(root) && (
        <MenuItem
          icon={<ClipboardPasteRegular />}
          onClick={() => paste(root)}
        >
          {t('characters.paste')}
        </MenuItem>
      )}
    </>
  );
}

export function CharacterTree({
  playerId,
  ownerName,
  entries,
  label,
  emptyText,
  onImport,
}: {
  playerId: string;
  ownerName?: string;
  entries: readonly CharacterEntry[];
  label: string;
  emptyText?: string;
  onImport: (moduleId: string) => void;
}) {
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const trees = useCharacterTrees(roomId);
  const canManage = useCanManageCharacters();
  const treeRef = useRef<HTMLDivElement>(null);
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const openFolders = openFoldersOf(
    useCharacterTree((state) => state.openFolders),
    playerId,
  ).filter((path) => byPath.has(path));
  const pending = useCharacterTree((state) =>
    state.pendingCreate?.playerId === playerId ? state.pendingCreate : null,
  );
  const isRootDropTarget = useCharacterTree(
    (state) => state.dropTarget?.playerId === playerId && state.dropTarget.folder === null,
  );
  const search = useCharacterTree((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(entries, search);

  const reveal = (entry: CharacterEntry) => {
    const state = store.getState();
    const folder = entry.isFolder ? entry.path : entry.parentPath;
    if (folder) state.openFolder(playerId, folder);
    state.select({ playerId, path: entry.path });
    state.setSearch('');
    revealTreeRow(treeRef.current, 'data-character-item', entry.path);
  };

  const visible = getVisibleTreeItems(entries, new Set(openFolders));
  const pendingIndex = pending
    ? pendingCreateIndex(visible, {
        isFolder: pending.itemType === 'folder',
        parentPath: pending.parentPath,
      })
    : -1;
  const pendingRow = pending && (
    <CharacterItemCreate
      key={`${pending.itemType}:${pending.parentPath ?? 'root'}`}
      pending={pending}
      entries={entries}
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
      empty={
        trees.isSuccess &&
        !entries.length &&
        !pending &&
        emptyText && <ExplorerMessage>{emptyText}</ExplorerMessage>
      }
      rootMenu={
        canManage && (
          <CharacterRootMenuItems
            playerId={playerId}
            onImport={(moduleId) => {
              store.getState().select(null);
              onImport(moduleId);
            }}
          />
        )
      }
    >
      {searching ? (
        results.map((item) => (
          <CharacterItem
            key={item.path}
            item={item}
            entries={byPath}
            playerId={playerId}
            ownerName={ownerName}
            onReveal={() => reveal(item)}
          />
        ))
      ) : (
        <>
          {visible.map((item, index) => (
            <Fragment key={item.path}>
              {index === pendingIndex && pendingRow}
              <CharacterItem
                item={item}
                entries={byPath}
                playerId={playerId}
                ownerName={ownerName}
              />
            </Fragment>
          ))}
          {pendingIndex === visible.length && pendingRow}
        </>
      )}
    </ExplorerTree>
  );
}
