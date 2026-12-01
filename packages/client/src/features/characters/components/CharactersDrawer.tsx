import { usePlayerProfile } from '@client/api/player/useProfile';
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
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowUploadRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type CharacterEntry, type CharacterTree, useCharacterTrees } from '../api/characters';
import { characterKind, useCharactersExplorer } from '../hooks/useCharactersExplorer';
import { useCharacterTreeState } from '../stores/characterTree';
import { ModuleAction, ModuleMenuItems, NewCharacterAction } from './NewCharacter';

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

  const choose = (tree: string, moduleId: string) => {
    const selected = actions.selected().filter((located) => located.tree === tree);
    const only = selected.length === 1 ? selected[0]?.item : undefined;
    target.current = { tree, folder: getTargetFolder(only) };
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
  onBegin,
}: {
  explorer: Explorer;
  tree: string;
  onChoose: (moduleId: string) => void;
  onBegin?: () => void;
}) {
  const { t } = useTranslation();
  const begin = (kind: string) => {
    onBegin?.();
    beginCreate(explorer, tree, kind);
  };
  const canCreateFolders = explorer.adapter.createKinds.some((kind) => kind.kind === 'folder');
  return (
    <>
      <NewCharacterAction onCreate={(moduleId) => begin(characterKind(moduleId))} />
      {canCreateFolders && (
        <IconAction
          label={t('characters.newFolder')}
          icon={<FolderAddRegular />}
          onClick={() => begin('folder')}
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
  onChoose,
}: {
  tree: CharacterTree;
  explorer: {
    adapter: ExplorerAdapter<CharacterEntry>;
    actions: ExplorerActions<CharacterEntry>;
  };
  onChoose: (moduleId: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, tree.playerId, tree.entries);

  return (
    <div
      {...drop}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ExplorerSection
        title={tree.playerName}
        open={open}
        onOpenChange={setOpen}
        menu={
          <>
            {explorer.adapter.createKinds.map((kind) => (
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
        />
      </ExplorerSection>
    </div>
  );
}

export function CharactersDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const explorer = useCharactersExplorer();
  const { store } = explorer.adapter;
  const { data: me } = usePlayerProfile(roomId);
  const trees = useCharacterTrees(roomId);
  const own = trees.data?.find((tree) => tree.playerId === me?.id);
  const ownId = own?.playerId ?? me?.id ?? '';
  const others = trees.data?.filter((tree) => tree.playerId !== me?.id) ?? [];
  const entries = own?.entries ?? NO_ENTRIES;
  const search = useCharacterTreeState((state) => state.search);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, ownId, entries);
  const picker = useImportPicker(explorer);

  return (
    <Explorer
      {...drop}
      title={t('characters.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      actions={
        <>
          <CreateActions
            explorer={explorer}
            tree={ownId}
            onChoose={(moduleId) => picker.choose(ownId, moduleId)}
          />
          {picker.fileInput}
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
          tree={tree}
          explorer={explorer}
          onChoose={(moduleId) => picker.choose(tree.playerId, moduleId)}
        />
      ))}
    >
      {trees.isError && <ExplorerMessage>{trees.error.message}</ExplorerMessage>}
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
