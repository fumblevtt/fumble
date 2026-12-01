import { usePlayerProfile } from '@client/api/player/useProfile';
import { Explorer, ExplorerMessage } from '@client/components/Explorer/Explorer';
import { getTargetFolder } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import {
  ArrowUploadRegular,
  FolderAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { type CharacterEntry, useCharacterTrees } from '../api/characters';
import { useCharacterTree, useCharacterTreeStore } from '../stores/characterTree';
import { CharacterTree, useCharacterImport, useCharacterTreeDrag } from './CharacterTree';
import { ModuleAction, NewCharacterAction, useCanManageCharacters } from './NewCharacter';
import { OtherPlayerCharacters } from './OtherPlayerCharacters';

const NO_ENTRIES: CharacterEntry[] = [];

export function CharactersDrawer() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useCharacterTreeStore();
  const { data: me } = usePlayerProfile(roomId);
  const trees = useCharacterTrees(roomId);
  const canManage = useCanManageCharacters();
  const own = trees.data?.find((tree) => tree.playerId === me?.id);
  const ownId = own?.playerId ?? me?.id ?? '';
  const others = trees.data?.filter((tree) => tree.playerId !== me?.id) ?? [];
  const entries = own?.entries ?? NO_ENTRIES;
  const search = useCharacterTree((state) => state.search);
  const drag = useCharacterTreeDrag(ownId, entries);
  const { choose, fileInput } = useCharacterImport(ownId);

  const selectedFolder = () => {
    const { selected } = store.getState();
    const entry =
      selected?.playerId === ownId
        ? entries.find((candidate) => candidate.path === selected.path)
        : undefined;
    return getTargetFolder(entry);
  };

  const beginCreate = (itemType: 'character' | 'folder', moduleId?: string) =>
    store
      .getState()
      .beginCreate({ itemType, parentPath: selectedFolder(), playerId: ownId, moduleId });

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
          <ModuleAction
            icon={<ArrowUploadRegular />}
            label={t('characters.importCharacters')}
            labelOf={(module) => t('characters.importCharactersOf', { module })}
            onPick={(moduleId) => choose(selectedFolder(), moduleId)}
          />
          {fileInput}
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
      <CharacterTree
        playerId={ownId}
        entries={entries}
        label={t('characters.title')}
        onImport={(moduleId) => choose(null, moduleId)}
      />
    </Explorer>
  );
}
