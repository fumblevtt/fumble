import { useNotes } from '@client/api/notes';
import { useCan } from '@client/api/permissions';
import { revealTreeRow } from '@client/components/Explorer/Explorer';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useCharacterTrees } from '@client/features/characters/api/characters';
import {
  revealCharacter,
  useCharacterTreeStore,
} from '@client/features/characters/stores/characterTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import { revealNote, useNotesStore } from '@client/features/notes/stores/notes';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import {
  revealScene,
  SCENE_TREE,
  useSceneTreeStore,
} from '@client/features/scenes/stores/sceneTree';
import { useDrawerStore } from '@client/stores/drawer';
import type { Tab } from '@client/stores/tabs';
import { RolePermission } from '@fumblevtt/shared';

export function useRevealTab() {
  const roomId = useRoomId();
  const show = useDrawerStore((state) => state.show);
  const sceneTree = useSceneTreeStore();
  const notesTree = useNotesStore();
  const characterTree = useCharacterTreeStore();
  const canNavigate = useCan(roomId)(RolePermission.NavigateScenes);
  const scenes = useSceneItems(roomId, { enabled: canNavigate });
  const { data: notes } = useNotes(roomId);
  const { data: characterTrees } = useCharacterTrees(roomId);

  return (tab: Tab) => {
    if (tab.kind === 'scene') {
      const scene = scenes.get(tab.id);
      if (!scene) return;
      revealScene(sceneTree, scene);
      sceneTree.getState().setSearch('');
      show('scenes');
      revealTreeRow(document.body, 'data-explorer-key', itemKey(SCENE_TREE, scene));
    } else if (tab.kind === 'note') {
      const note = notes?.find((candidate) => candidate.id === tab.id);
      if (!note) return;
      revealNote(notesTree, note);
      notesTree.getState().setSearch('');
      show('notes');
      revealTreeRow(document.body, 'data-explorer-key', itemKey(note.playerId, note));
    } else {
      const tree = characterTrees?.find((candidate) =>
        candidate.entries.some((entry) => entry.id === tab.id),
      );
      const entry = tree?.entries.find((candidate) => candidate.id === tab.id);
      if (!tree || !entry) return;
      revealCharacter(characterTree, tree.playerId, entry);
      characterTree.getState().setSearch('');
      show('characters');
      revealTreeRow(document.body, 'data-explorer-key', itemKey(tree.playerId, entry));
    }
  };
}
