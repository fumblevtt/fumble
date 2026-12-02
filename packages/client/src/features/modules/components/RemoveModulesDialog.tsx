import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

type Request = { titles: string[]; resolve: (confirmed: boolean) => void };

/** Asks before modules are removed, since their characters are disabled until reinstalled. */
export function useConfirmModuleRemoval() {
  const [request, setRequest] = useState<Request | null>(null);

  const confirm = (titles: string[]) =>
    titles.length
      ? new Promise<boolean>((resolve) => setRequest({ titles, resolve }))
      : Promise.resolve(true);

  const close = (confirmed: boolean) => {
    request?.resolve(confirmed);
    setRequest(null);
  };

  return { confirm, dialogProps: { titles: request?.titles ?? [], open: !!request, close } };
}

export function RemoveModulesDialog({
  titles,
  open,
  close,
}: ReturnType<typeof useConfirmModuleRemoval>['dialogProps']) {
  const { t } = useTranslation();
  return (
    <Dialog
      modalType="alert"
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) close(false);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('modules.removeTitle', { count: titles.length })}</DialogTitle>
          <DialogContent>
            <ul>
              {titles.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
            {t('modules.removeBody')}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              onClick={() => close(true)}
            >
              {t('modules.remove')}
            </Button>
            <Button
              appearance="secondary"
              onClick={() => close(false)}
            >
              {t('common.cancel')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
