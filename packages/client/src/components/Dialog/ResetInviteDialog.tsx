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

export function ResetInviteDialog({ onClose }: DialogContentProps<boolean>) {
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
          <DialogTitle>{t('invite.resetConfirm.title')}</DialogTitle>
          <DialogContent>{t('invite.resetConfirm.body')}</DialogContent>
          <DialogActions>
            <Button
              appearance="secondary"
              onClick={() => onClose(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              appearance="primary"
              onClick={() => onClose(true)}
            >
              {t('invite.resetConfirm.confirm')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
