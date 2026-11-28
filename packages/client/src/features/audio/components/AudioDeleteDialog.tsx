import type { AudioLibraryEntry } from '@fumblevtt/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

export function AudioDeleteDialog({
  entry,
  pending,
  onDelete,
  onClose,
}: {
  entry: AudioLibraryEntry | null;
  pending: boolean;
  onDelete: (entry: AudioLibraryEntry) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(_, { open }) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('audio.delete.title', { name: entry?.name })}</DialogTitle>
          <DialogContent>
            {entry?.isFolder ? t('audio.delete.folderDescription') : t('audio.delete.description')}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              disabled={pending}
              onClick={() => {
                if (entry) onDelete(entry);
              }}
            >
              {t('common.delete')}
            </Button>
            <Button
              appearance="secondary"
              disabled={pending}
              onClick={onClose}
            >
              {t('common.cancel')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
