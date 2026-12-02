import type { DialogContentProps } from '@client/components/Dialog/DialogProvider';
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

export function OrphanAttachmentsDialog({
  names,
  onClose,
}: { names: readonly string[] } & DialogContentProps<boolean>) {
  const { t } = useTranslation();
  return (
    <Dialog
      modalType="alert"
      open
      onOpenChange={(_, data) => {
        if (!data.open) onClose(false);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('notes.attachments.orphans.title', { count: names.length })}</DialogTitle>
          <DialogContent>
            <p>{t('notes.attachments.orphans.body', { count: names.length })}</p>
            <ul>
              {names.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              onClick={() => onClose(true)}
            >
              {t('common.delete')}
            </Button>
            <Button
              appearance="secondary"
              onClick={() => onClose(false)}
            >
              {t('notes.attachments.orphans.keep')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
