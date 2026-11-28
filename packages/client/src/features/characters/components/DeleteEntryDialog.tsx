import type { TreeEntry } from '@fumblevtt/shared';
import { isInFolder } from '@client/components/Explorer/paths';
import { useRoomId } from '@client/components/Room/RoomContext';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { useCharacterMutations } from '../api/characters';
import { useTabsStore } from '@client/stores/tabs';
import { useTranslation } from 'react-i18next';

export function DeleteEntryDialog({
  item,
  entries,
  owner,
  open,
  onOpenChange,
}: {
  item: TreeEntry;
  entries: Iterable<TreeEntry>;
  owner?: { playerId: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { remove } = useCharacterMutations(roomId);
  const { t } = useTranslation();

  const deleteItem = () =>
    remove.mutate(
      { path: item.path, playerId: owner?.playerId },
      {
        onSuccess: () => {
          onOpenChange(false);
          const deleted = new Set(
            [...entries].flatMap((entry) =>
              entry.id && isInFolder(entry.path, item.path) ? [entry.id] : [],
            ),
          );
          tabs.getState().close((tab) => tab.kind === 'character' && deleted.has(tab.id));
        },
      },
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => onOpenChange(data.open)}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>
            {item.isFolder
              ? t('characters.deleteFolderTitle')
              : t('characters.deleteCharacterTitle')}
          </DialogTitle>
          <DialogContent>
            {t(item.isFolder ? 'characters.deleteFolderBody' : 'characters.deleteCharacterBody', {
              name: item.name,
              owner: owner?.name,
              context: owner ? 'owner' : undefined,
            })}{' '}
            {t('characters.cannotUndo')}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              disabled={remove.isPending}
              onClick={deleteItem}
            >
              {t('common.delete')}
            </Button>
            <Button
              appearance="secondary"
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
