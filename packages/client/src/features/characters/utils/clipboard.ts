import type { TreeEntry } from '@fumblevtt/shared';
import { isInFolder } from '@client/components/Explorer/paths';
import { canMoveInto } from '@client/components/Explorer/tree';

export type Clipboard = { action: 'cut' | 'copy'; playerId: string; path: string };

export type PasteTarget = { playerId: string; folder: string | null };

export function canCopyInto(item: TreeEntry, folder: string | null): boolean {
  return !item.isFolder || folder === null || !isInFolder(folder, item.path);
}

export function canPasteInto(
  clipboard: Clipboard | null,
  item: TreeEntry | undefined,
  { playerId, folder }: PasteTarget,
): boolean {
  if (!clipboard || !item) return false;
  if (clipboard.playerId !== playerId) return true;
  return clipboard.action === 'cut' ? canMoveInto(item, folder) : canCopyInto(item, folder);
}
