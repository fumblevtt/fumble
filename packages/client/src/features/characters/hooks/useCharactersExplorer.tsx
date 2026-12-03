import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { type Located, itemKey } from '@client/components/Explorer/core/logic';
import {
  type ExplorerAdapter,
  useExplorerActions,
} from '@client/components/Explorer/core/useExplorerActions';
import { isJsonFile } from '@client/components/Explorer/files';
import { isInFolder } from '@client/components/Explorer/paths';
import { useRoomModules } from '@client/api/modules';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { fetchSheetModule } from '@client/hooks/useSheetModule';
import { getActiveTab, useTabs, useTabsStore } from '@client/stores/tabs';
import { MenuItem } from '@fluentui/react-components';
import { ArrowDownloadRegular, FolderAddRegular, PersonAddRegular } from '@fluentui/react-icons';
import { isJsonObject } from '@fumblevtt/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type CharacterEntry,
  type CharacterTree,
  readCharacterFile,
  useCharacterMutations,
  useCharacterTrees,
  useExportCharacter,
} from '../api/characters';
import { CharacterIcon } from '../components/CharacterIcon';
import { useCanManageCharacters, useCharacterModules } from '../components/NewCharacter';
import { useCharacterTreeStore } from '../stores/characterTree';
import { useOpenCharacter } from './useOpenCharacter';

const NO_TREES: never[] = [];
const CHARACTER_KIND_PREFIX = 'character:';

export const characterKind = (moduleId: string) => `${CHARACTER_KIND_PREFIX}${moduleId}`;

export function useCharactersExplorer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const tabs = useTabsStore();
  const openCharacter = useOpenCharacter();
  const canManage = useCanManageCharacters();
  const modules = useCharacterModules();
  const { data: roomModules = NO_TREES } = useRoomModules(roomId);
  const moduleTitles = new Map(roomModules.map((module) => [module.moduleId, module.title]));
  const { data: trees = NO_TREES } = useCharacterTrees(roomId);
  const mutations = useCharacterMutations(roomId);
  const exportCharacter = useExportCharacter(roomId);
  const importModule = useRef<string>(undefined);
  const items = trees.flatMap((tree) =>
    tree.entries.map((entry): Located<CharacterEntry> => ({ tree: tree.playerId, item: entry })),
  );
  const currentId = useTabs((state) => {
    const active = getActiveTab(state);
    return active?.kind === 'character' ? active.id : null;
  });

  const closeTabsWithin = (tree: string, item: CharacterEntry) => {
    const current = queryClient.getQueryData<CharacterTree[]>(queryKeys.room(roomId).characters);
    const ids = new Set([
      item.id,
      ...(current ?? [])
        .filter((candidate) => candidate.playerId === tree)
        .flatMap((candidate) => candidate.entries)
        .filter((entry) => isInFolder(entry.path, item.path))
        .map((entry) => entry.id),
    ]);
    tabs.getState().close((tab) => tab.kind === 'character' && ids.has(tab.id));
  };

  const createCharacter = async (
    tree: string,
    name: string,
    parentPath: string | null,
    kind: string,
  ) => {
    const moduleId = kind.slice(CHARACTER_KIND_PREFIX.length);
    const sheetModule = await fetchSheetModule(roomId, moduleId);
    const data = sheetModule?.createData(name);
    if (!isJsonObject(data)) throw new Error(t('characters.error.noSheetData'));
    return mutations.create.mutateAsync({ name, parentPath, moduleId, data, playerId: tree });
  };

  const importFiles = async (tree: string, files: readonly File[], folder: string | null) => {
    const picked = importModule.current ?? modules[0]?.moduleId;
    importModule.current = undefined;
    const imported: CharacterEntry[] = [];
    for (const file of files) {
      try {
        const { name, moduleId, data } = await readCharacterFile(roomId, file, picked);
        imported.push(
          await mutations.create.mutateAsync({
            name,
            parentPath: folder,
            moduleId,
            data,
            playerId: tree,
          }),
        );
      } catch (error) {
        showToast({
          intent: 'error',
          title: t('characters.error.import'),
          text: error instanceof Error ? error.message : undefined,
        });
      }
    }
    store.getState().select(imported.map((entry) => itemKey(tree, entry)));
    for (const entry of imported) {
      if (entry.id) tabs.getState().open('character', entry.id, { preview: false });
    }
    return imported;
  };

  const adapter: ExplorerAdapter<CharacterEntry> = {
    id: 'character',
    store,
    items,
    files: {
      rename: async (tree, item, name) => ({
        ...item,
        ...(await mutations.rename.mutateAsync({ playerId: tree, path: item.path, name })),
      }),
      move: async (from, tree, parentPath) => ({
        ...from.item,
        ...(await mutations.move.mutateAsync({
          playerId: from.tree,
          path: from.item.path,
          parentPath,
          targetPlayerId: tree,
        })),
      }),
      copy: async (from, tree, parentPath) => ({
        ...from.item,
        ...(await mutations.copy.mutateAsync({
          playerId: from.tree,
          path: from.item.path,
          parentPath,
          targetPlayerId: tree,
        })),
      }),
      trash: async (tree, item) => {
        const trashId = await mutations.remove.mutateAsync({ playerId: tree, path: item.path });
        closeTabsWithin(tree, item);
        return trashId;
      },
      restore: (tree, trashId) => mutations.restore.mutateAsync({ playerId: tree, trashId }),
    },
    create: (tree, { name, parentPath, kind }) =>
      kind === 'folder'
        ? mutations.create.mutateAsync({ name, parentPath, isFolder: true, playerId: tree })
        : createCharacter(tree, name, parentPath, kind),
    createKinds: [
      ...modules.map((module) => ({
        kind: characterKind(module.moduleId),
        isFolder: false,
        label:
          modules.length === 1
            ? t('characters.newCharacter')
            : t('characters.newCharacterOf', { module: module.title }),
        inputLabel: t('characters.newCharacterName'),
        icon: <PersonAddRegular />,
      })),
      ...(canManage
        ? [
            {
              kind: 'folder',
              isFolder: true,
              label: t('characters.newFolder'),
              inputLabel: t('characters.newFolderName'),
              icon: <FolderAddRegular />,
            },
          ]
        : []),
    ],
    clipboard: canManage ? ['cut', 'copy'] : [],
    crossTree: true,
    linkKind: 'character',
    currentId,
    icon: (item, open) => (
      <CharacterIcon
        entry={item}
        open={open}
      />
    ),
    canRename: (item) => item.isFolder,
    description: (item) =>
      item.isFolder || !item.moduleId ? undefined : (moduleTitles.get(item.moduleId) ?? undefined),
    badge: (item) => (item.disabled ? t('characters.moduleRemoved') : undefined),
    acceptsFile: isJsonFile,
    open: ({ item }, { preview }) => openCharacter(item, { preview, focus: !preview }),
    menuItems: (selected) => {
      const [single] = selected;
      const id = selected.length === 1 ? single?.item.id : null;
      if (!id) return null;
      return (
        <MenuItem
          icon={<ArrowDownloadRegular />}
          onClick={() => exportCharacter.mutate(id)}
        >
          {t('characters.export')}
        </MenuItem>
      );
    },
    upload: importFiles,
  };

  return {
    adapter,
    actions: useExplorerActions(adapter),
    pickImportModule: (moduleId: string) => {
      importModule.current = moduleId;
    },
  };
}
