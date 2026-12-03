import { usePlayerProfile } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import {
  ExplorerDropOverlay,
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import {
  Explorer,
  type ExplorerCard,
  ExplorerEmpty,
  ExplorerError,
} from '@client/components/Explorer/Explorer';
import { PlayerTreeBlock, PlayerTreesSection } from '@client/components/Explorer/PlayerTrees';
import {
  countMatches,
  filterTreeItems,
  getTargetFolder,
  isSearching,
} from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { queryClient } from '@client/lib/queryClient';
import { playerAvatarProps } from '@client/utils/userAppearance';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowUploadRegular,
  ContactCardRegular,
  FolderAddRegular,
  PersonAddRegular,
  SearchRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type CharacterEntry, type CharacterTree, useCharacterTrees } from '../api/characters';
import { characterKind, useCharactersExplorer } from '../hooks/useCharactersExplorer';
import { useCharacterTreeState } from '../stores/characterTree';
import {
  ModuleAction,
  ModuleMenuItems,
  NewCharacterAction,
  useCanManageCharacters,
  useCharacterModules,
} from './NewCharacter';

const NO_ENTRIES: CharacterEntry[] = [];

type Explorer = ReturnType<typeof useCharactersExplorer>;

function beginCreate({ adapter, actions }: Explorer, tree: string, kind: string) {
  const selected = actions.selected().filter((located) => located.tree === tree);
  const target = selected.length === 1 ? selected[0]?.item : undefined;
  adapter.store.getState().beginCreate({ tree, kind, parentPath: getTargetFolder(target) });
}

function useImportPicker({ actions, pickImportModule }: Explorer) {
  const input = useRef<HTMLInputElement>(null);
  const target = useRef({ tree: '', folder: null as string | null });

  const choose = (tree: string, moduleId: string, folder?: string | null) => {
    const selected = actions.selected().filter((located) => located.tree === tree);
    const only = selected.length === 1 ? selected[0]?.item : undefined;
    target.current = { tree, folder: folder === undefined ? getTargetFolder(only) : folder };
    pickImportModule(moduleId);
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
        const files = [...(event.currentTarget.files ?? [])];
        event.currentTarget.value = '';
        void actions.upload(target.current.tree, files, target.current.folder);
      }}
    />
  );

  return { choose, fileInput };
}

function CreateActions({
  explorer,
  tree,
  onChoose,
}: {
  explorer: Explorer;
  tree: string;
  onChoose: (moduleId: string) => void;
}) {
  const { t } = useTranslation();
  const canCreateFolders = explorer.adapter.createKinds.some((kind) => kind.kind === 'folder');
  return (
    <>
      <NewCharacterAction
        onCreate={(moduleId) => beginCreate(explorer, tree, characterKind(moduleId))}
      />
      {canCreateFolders && (
        <IconAction
          label={t('characters.newFolder')}
          icon={<FolderAddRegular />}
          onClick={() => beginCreate(explorer, tree, 'folder')}
        />
      )}
      <ModuleAction
        icon={<ArrowUploadRegular />}
        label={t('characters.importCharacters')}
        labelOf={(module) => t('characters.importCharactersOf', { module })}
        onPick={onChoose}
      />
    </>
  );
}

function OtherPlayerCharacters({
  tree,
  explorer,
  search,
  onChoose,
}: {
  tree: CharacterTree;
  explorer: Explorer;
  search: string;
  onChoose: (moduleId: string) => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: users } = useRoomUsers(roomId);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, tree.playerId, tree.entries);
  const count = isSearching(search)
    ? countMatches(tree.entries, search)
    : tree.entries.filter((entry) => !entry.isFolder).length;

  return (
    <PlayerTreeBlock
      name={tree.playerName}
      avatar={playerAvatarProps(users, tree.playerId, tree.playerName)}
      count={String(count)}
      empty={count === 0}
      searching={isSearching(search)}
      dropZone={drop}
      menu={
        <>
          {explorer.adapter.createKinds.map((kind) => (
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
          <ModuleMenuItems
            icon={<ArrowUploadRegular />}
            label={t('characters.importMenu')}
            labelOf={(module) => t('characters.importMenuOf', { module })}
            onPick={onChoose}
          />
        </>
      }
    >
      <FileExplorerTree
        adapter={explorer.adapter}
        actions={explorer.actions}
        tree={tree.playerId}
        items={tree.entries}
        label={t('characters.ownerTree', { name: tree.playerName })}
        levelOffset={1}
      />
    </PlayerTreeBlock>
  );
}

export function CharactersDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const explorer = useCharactersExplorer();
  const { store } = explorer.adapter;
  const { data: me } = usePlayerProfile(roomId);
  const trees = useCharacterTrees(roomId);
  const modules = useCharacterModules();
  const canManage = useCanManageCharacters();
  const own = trees.data?.find((tree) => tree.playerId === me?.id);
  const ownId = own?.playerId ?? me?.id ?? '';
  const others = trees.data?.filter((tree) => tree.playerId !== me?.id) ?? [];
  const entries = own?.entries ?? NO_ENTRIES;
  const search = useCharacterTreeState((state) => state.search);
  const creating = useCharacterTreeState((state) => state.pendingCreate !== null);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, ownId, entries);
  const picker = useImportPicker(explorer);
  const searching = isSearching(search);
  const shownOthers = searching
    ? others.filter((tree) => filterTreeItems(tree.entries, search).length > 0)
    : others;
  const onlyOther = shownOthers.length === 1 ? shownOthers[0] : undefined;
  const dropOnOther = useExplorerDropZone(
    explorer.adapter,
    explorer.actions,
    onlyOther?.playerId ?? '',
    onlyOther?.entries ?? NO_ENTRIES,
    !!onlyOther,
  );
  const matches =
    countMatches(entries, search) +
    others.reduce((sum, tree) => sum + countMatches(tree.entries, search), 0);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).characters });
  const [onlyModule] = modules;
  const single = modules.length === 1 ? onlyModule : undefined;

  const cards: ExplorerCard[] = onlyModule
    ? [
        {
          key: 'character',
          icon: <PersonAddRegular />,
          label: t('characters.empty.newCharacter'),
          description: t('characters.empty.newCharacterHint', {
            modules: modules.map((module) => module.title).join(', '),
          }),
          onClick: single
            ? () => beginCreate(explorer, ownId, characterKind(single.moduleId))
            : undefined,
          menu: single ? undefined : (
            <ModuleMenuItems
              icon={<PersonAddRegular />}
              label={t('characters.newCharacter')}
              labelOf={(module) => t('characters.newCharacterOf', { module })}
              onPick={(moduleId) => beginCreate(explorer, ownId, characterKind(moduleId))}
            />
          ),
        },
        {
          key: 'import',
          icon: <ArrowUploadRegular />,
          label: t('characters.empty.import'),
          description: t('characters.empty.importHint'),
          onClick: single ? () => picker.choose(ownId, single.moduleId, null) : undefined,
          menu: single ? undefined : (
            <ModuleMenuItems
              icon={<ArrowUploadRegular />}
              label={t('characters.importMenu')}
              labelOf={(module) => t('characters.importMenuOf', { module })}
              onPick={(moduleId) => picker.choose(ownId, moduleId, null)}
            />
          ),
        },
      ]
    : [];

  return (
    <Explorer
      {...drop}
      id="characters"
      title={t('characters.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      resultCount={matches}
      libraryMenu={
        onlyModule ? (
          <>
            {explorer.adapter.createKinds.map((kind) => (
              <MenuItem
                key={kind.kind}
                icon={kind.icon}
                onClick={() => beginCreate(explorer, ownId, kind.kind)}
              >
                {kind.label}
              </MenuItem>
            ))}
            <ModuleMenuItems
              icon={<ArrowUploadRegular />}
              label={t('characters.importMenu')}
              labelOf={(module) => t('characters.importMenuOf', { module })}
              onPick={(moduleId) => picker.choose(ownId, moduleId, null)}
            />
          </>
        ) : undefined
      }
      overlay={
        <ExplorerDropOverlay
          store={store}
          rootLabel={(tree) =>
            tree === ownId
              ? t('explorer.library')
              : (others.find((other) => other.playerId === tree)?.playerName ?? '')
          }
          describe={(count) => t('characters.drop.files', { count })}
          rejected={t('characters.drop.rejected')}
        />
      }
      actions={
        <>
          <CreateActions
            explorer={explorer}
            tree={ownId}
            onChoose={(moduleId) => picker.choose(ownId, moduleId)}
          />
          <IconAction
            label={t('characters.collapseFolders')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
      footer={
        shownOthers.length ? (
          <PlayerTreesSection
            key="players"
            title={t('characters.players')}
            searching={searching}
            dropZone={onlyOther ? dropOnOther : undefined}
          >
            {shownOthers.map((tree) => (
              <OtherPlayerCharacters
                key={tree.playerId}
                tree={tree}
                explorer={explorer}
                search={search}
                onChoose={(moduleId) => picker.choose(tree.playerId, moduleId)}
              />
            ))}
          </PlayerTreesSection>
        ) : undefined
      }
    >
      {picker.fileInput}
      {trees.isError && (
        <ExplorerError
          message={trees.error.message}
          onRetry={refresh}
        />
      )}
      {trees.isSuccess && !entries.length && !searching && !creating && (
        <ExplorerEmpty
          icon={<ContactCardRegular />}
          title={t('characters.empty.title')}
          body={
            onlyModule
              ? t('characters.empty.body')
              : canManage
                ? t('characters.empty.noModules')
                : t('characters.empty.readOnly')
          }
          cards={cards}
          drop={
            onlyModule
              ? {
                  title: t('characters.empty.dropTitle'),
                  description: t('characters.empty.dropHint'),
                  onChoose: () => picker.choose(ownId, onlyModule.moduleId, null),
                }
              : undefined
          }
        />
      )}
      {searching && matches === 0 && (
        <ExplorerEmpty
          icon={<SearchRegular />}
          title={t('characters.noResults', { query: search.trim() })}
          body={t('characters.noResultsBody', { count: others.length + 1 })}
          links={[
            { label: t('explorer.clearSearch'), onClick: () => store.getState().setSearch('') },
          ]}
        />
      )}
      <FileExplorerTree
        adapter={explorer.adapter}
        actions={explorer.actions}
        tree={ownId}
        items={entries}
        label={t('characters.title')}
      />
    </Explorer>
  );
}
