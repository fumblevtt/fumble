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

/** Asked before a file goes into a scene that already has something on it. */
export function ImportSceneDialog({
  fileName,
  replaces,
  onClose,
}: { fileName: string; replaces: boolean } & DialogContentProps<boolean>) {
  const { t } = useTranslation();
  const kind = replaces ? 'replace' : 'add';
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
          <DialogTitle>{t(`board.import.${kind}.title`)}</DialogTitle>
          <DialogContent>{t(`board.import.${kind}.body`, { file: fileName })}</DialogContent>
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
              {t(`board.import.${kind}.confirm`)}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
