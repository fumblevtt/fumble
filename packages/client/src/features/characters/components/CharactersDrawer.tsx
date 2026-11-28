import { usePlayerProfile } from '@client/api/player/useProfile';
import {
  Explorer,
  ExplorerMessage,
  ExplorerTree,
  revealTreeRow,
} from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowUploadRegular,
  ClipboardPasteRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { Fragment, useRef } from 'react';
import { fetchSheetModule } from '@client/hooks/useSheetModule';
import {
  type CharacterEntry,
  useCharacterMutations,
  useCharacterTrees,
  useImportCharacter,
} from '../api/characters';
import { usePaste } from '../hooks/usePaste';
import { treeDragState, useCharacterTree, useCharacterTreeStore } from '../stores/characterTree';
import { CharacterItem } from './CharacterItem';
import { CharacterItemCreate } from './CharacterItemCreate';
import {
  NewCharacterAction,
  NewCharacterMenuItems,
  useCanManageCharacters,
  useCharacterModules,
} from './NewCharacter';
import { OtherPlayerCharacters } from './OtherPlayerCharacters';
import { useTranslation } from 'react-i18next';

const NO_ENTRIES: CharacterEntry[] = [];

export function CharactersDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const { data: me } = usePlayerProfile(roomId);
  const trees = useCharacterTrees(roomId);
  const { move } = useCharacterMutations(roomId);
  const importCharacter = useImportCharacter(roomId, (moduleId) =>
    fetchSheetModule(roomId, moduleId),
  );
  const canManage = useCanManageCharacters();
  const canCreate = useCharacterModules().length > 0;
  const importInput = useRef<HTMLInputElement>(null);
  const own = trees.data?.find((tree) => tree.playerId === me?.id);
  const ownId = own?.playerId ?? '';
  const others = trees.data?.filter((tree) => tree.playerId !== me?.id) ?? [];
  const entries = own?.entries ?? NO_ENTRIES;
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const draggable = new Map(entries.map((entry) => [entry.path, { ...entry, playerId: ownId }]));
  const { canPaste, paste } = usePaste(roomId);
  // Re-renders the root menu's paste item when something is copied.
  useCharacterTree((state) => state.clipboard);

  const storedOpenFolders = useCharacterTree((state) => state.openFolders);
  const openFolders = own
    ? storedOpenFolders.filter((path) => byPath.has(path))
    : storedOpenFolders;
  const pendingCreate = useCharacterTree((state) => state.pendingCreate);
  const isRootDropTarget = useCharacterTree(
    (state) => state.dropTarget?.playerId === ownId && state.dropTarget.folder === null,
  );
  const search = useCharacterTree((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(entries, search);
  const treeRef = useRef<HTMLDivElement>(null);

  const reveal = (entry: CharacterEntry) => {
    const state = store.getState();
    const folder = entry.isFolder ? entry.path : entry.parentPath;
    if (folder) state.openFolder(folder);
    state.select(entry.path);
    state.setSearch('');
    revealTreeRow(treeRef.current, 'data-character-item', entry.path);
  };

  const selectedFolder = () => {
    const { selectedPath } = store.getState();
    return getTargetFolder(selectedPath ? byPath.get(selectedPath) : undefined);
  };

  const beginCreate = (itemType: 'character' | 'folder', moduleId?: string) =>
    store.getState().beginCreate({ itemType, parentPath: selectedFolder(), moduleId });

  const importFiles = (files: FileList | null) => {
    const parentPath = selectedFolder();
    for (const file of files ?? []) importCharacter.mutate({ file, parentPath });
  };

  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-character-item',
    attribute: 'data-character-item',
    items: draggable,
    enabled: canManage && !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: (item, folder) => item.playerId !== ownId || canMoveInto(item, folder),
    getState: () => {
      const { openFolders: open, openFolder } = store.getState();
      return treeDragState(store, ownId, open, openFolder);
    },
    onMove: (dragged, folder) =>
      move.mutate({
        path: dragged.path,
        parentPath: folder,
        fromPlayerId: dragged.playerId,
        toPlayerId: ownId,
      }),
  });

  const createHere = (parentPath: string | null) =>
    pendingCreate?.parentPath === parentPath &&
    !pendingCreate.playerId && (
      <CharacterItemCreate
        key={`${pendingCreate.itemType}:${parentPath ?? 'root'}`}
        pending={pendingCreate}
        entries={entries}
      />
    );

  return (
    <Explorer
      {...drag}
      title={t('characters.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      actions={
        <>
          <NewCharacterAction onCreate={(moduleId) => beginCreate('character', moduleId)} />
          {canManage && (
            <IconAction
              label={t('characters.newFolder')}
              icon={<FolderAddRegular />}
              onClick={() => beginCreate('folder')}
            />
          )}
          {canCreate && (
            <IconAction
              label={t('characters.importCharacters')}
              icon={<ArrowUploadRegular />}
              onClick={() => importInput.current?.click()}
            />
          )}
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            multiple
            hidden
            onChange={(event) => {
              importFiles(event.currentTarget.files);
              // Lets the same file be picked again.
              event.currentTarget.value = '';
            }}
          />
          <IconAction
            label={t('characters.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
      footer={others.map((tree) => (
        <OtherPlayerCharacters
          key={tree.playerId}
          playerId={tree.playerId}
          playerName={tree.playerName}
          entries={tree.entries}
        />
      ))}
    >
      {trees.isError && <ExplorerMessage>{trees.error.message}</ExplorerMessage>}
      <ExplorerTree
        ref={treeRef}
        label={t('characters.title')}
        openItems={openFolders}
        onOpenItemChange={(path, open) =>
          store.getState().setOpenFolders((folders) => toggleItem(folders, path, open))
        }
        dropTarget={isRootDropTarget}
        noMatches={searching && !results.length}
        onDeselect={() => store.getState().select(null)}
        empty={
          trees.isSuccess &&
          !entries.length &&
          (!pendingCreate || !!pendingCreate.playerId) && (
            <ExplorerMessage>{t('characters.empty')}</ExplorerMessage>
          )
        }
        rootMenu={
          canManage && (
            <>
              <NewCharacterMenuItems
                onCreate={(moduleId) =>
                  store
                    .getState()
                    .beginCreate({ itemType: 'character', parentPath: null, moduleId })
                }
              />
              <MenuItem
                icon={<FolderAddRegular />}
                onClick={() =>
                  store.getState().beginCreate({ itemType: 'folder', parentPath: null })
                }
              >
                {t('characters.newFolder')}
              </MenuItem>
              {canCreate && (
                <MenuItem
                  icon={<ArrowUploadRegular />}
                  onClick={() => {
                    store.getState().select(null);
                    importInput.current?.click();
                  }}
                >
                  {t('characters.importMenu')}
                </MenuItem>
              )}
              {me && canPaste({ playerId: me.id, folder: null }) && (
                <MenuItem
                  icon={<ClipboardPasteRegular />}
                  onClick={() => paste({ playerId: me.id, folder: null })}
                >
                  {t('characters.paste')}
                </MenuItem>
              )}
            </>
          )
        }
      >
        {searching ? (
          results.map((item) => (
            <CharacterItem
              key={item.path}
              item={item}
              entries={byPath}
              onReveal={() => reveal(item)}
            />
          ))
        ) : (
          <>
            {createHere(null)}
            {getVisibleTreeItems(entries, new Set(openFolders)).map((item) => (
              <Fragment key={item.path}>
                <CharacterItem
                  item={item}
                  entries={byPath}
                />
                {createHere(item.path)}
              </Fragment>
            ))}
          </>
        )}
      </ExplorerTree>
    </Explorer>
  );
}
