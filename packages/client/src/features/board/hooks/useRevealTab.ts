import { useNotes } from '@client/api/notes';
import { revealTreeRow } from '@client/components/Explorer/Explorer';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useCharacterTrees } from '@client/features/characters/api/characters';
import { useCharacterTreeStore } from '@client/features/characters/stores/characterTree';
import { useNotesStore } from '@client/features/notes/stores/notes';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { useSceneTreeStore } from '@client/features/scenes/stores/sceneTree';
import { useDrawerStore } from '@client/stores/drawer';
import type { Tab } from '@client/stores/tabs';

export function useRevealTab() {
  const roomId = useRoomId();
  const show = useDrawerStore((state) => state.show);
  const sceneTree = useSceneTreeStore();
  const notesTree = useNotesStore();
  const characterTree = useCharacterTreeStore();
  const scenes = useSceneItems(roomId);
  const { data: notes } = useNotes(roomId);
  const { data: characterTrees } = useCharacterTrees(roomId);

  return (tab: Tab) => {
    if (tab.kind === 'scene') {
      const scene = scenes.get(tab.id);
      if (!scene) return;
      const state = sceneTree.getState();
      if (scene.parentId) state.openFolder(scene.parentId);
      state.select(scene.id);
      state.setSearch('');
      show('scenes');
      revealTreeRow(document.body, 'data-scene-item', scene.id);
    } else if (tab.kind === 'note') {
      const note = notes?.find((candidate) => candidate.id === tab.id);
      if (!note) return;
      const state = notesTree.getState();
      if (note.parentPath) state.openFolder(note.playerId, note.parentPath);
      state.select({ playerId: note.playerId, path: note.path });
      state.setSearch('');
      show('notes');
      revealTreeRow(document.body, 'data-note-item', note.path);
    } else {
      const tree = characterTrees?.find((candidate) =>
        candidate.entries.some((entry) => entry.id === tab.id),
      );
      const entry = tree?.entries.find((candidate) => candidate.id === tab.id);
      if (!tree || !entry) return;
      const state = characterTree.getState();
      if (entry.parentPath) state.openFolder(tree.playerId, entry.parentPath);
      state.select({ playerId: tree.playerId, path: entry.path });
      state.setSearch('');
      show('characters');
      revealTreeRow(document.body, 'data-character-item', entry.path);
    }
  };
}
