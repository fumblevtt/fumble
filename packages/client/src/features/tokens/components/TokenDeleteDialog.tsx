import type { TokenLibraryEntry } from '@fumblevtt/shared';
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

export function TokenDeleteDialog({
  entry,
  pending,
  onDelete,
  onClose,
}: {
  entry: TokenLibraryEntry | null;
  pending: boolean;
  onDelete: (entry: TokenLibraryEntry) => void;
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
          <DialogTitle>{t('tokens.delete.title', { name: entry?.name })}</DialogTitle>
          <DialogContent>{t('tokens.delete.description')}</DialogContent>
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
