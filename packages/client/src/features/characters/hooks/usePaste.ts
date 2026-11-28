import { useCharacterMutations, useCharacterTrees } from '../api/characters';
import { getCharacterTreeStore } from '../stores/characterTree';
import { canPasteInto, type PasteTarget } from '../utils/clipboard';

export function usePaste(roomId: string) {
  const { copy, move } = useCharacterMutations(roomId);
  const { data: trees } = useCharacterTrees(roomId);
  const store = getCharacterTreeStore(roomId);

  const clipboardEntry = () => {
    const { clipboard } = store.getState();
    if (!clipboard) return undefined;
    const tree = trees?.find((candidate) => candidate.playerId === clipboard.playerId);
    return tree?.entries.find((entry) => entry.path === clipboard.path);
  };

  return {
    canPaste: (target: PasteTarget) =>
      canPasteInto(store.getState().clipboard, clipboardEntry(), target),
    paste: (target: PasteTarget) => {
      const { clipboard } = store.getState();
      const item = clipboardEntry();
      if (!clipboard || !item || !canPasteInto(clipboard, item, target)) return;
      if (clipboard.action === 'copy') {
        copy.mutate({
          path: item.path,
          parentPath: target.folder,
          fromPlayerId: clipboard.playerId,
          toPlayerId: target.playerId,
        });
      } else {
        move.mutate(
          {
            path: item.path,
            parentPath: target.folder,
            fromPlayerId: clipboard.playerId,
            toPlayerId: target.playerId,
          },
          { onSuccess: () => store.getState().setClipboard(null) },
        );
      }
    },
  };
}
