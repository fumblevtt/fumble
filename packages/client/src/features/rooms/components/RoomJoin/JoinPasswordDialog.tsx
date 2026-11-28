import type { DialogContentProps } from '@client/components/Dialog/DialogProvider';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
} from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface JoinPasswordDialogProps {
  userName: string;
  onJoin: (password: string) => Promise<void>;
}

export function JoinPasswordDialog({
  userName,
  onJoin,
  onClose,
}: JoinPasswordDialogProps & DialogContentProps<void>) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);

  return (
    <Dialog
      open
      onOpenChange={(_ev, data) => {
        if (!data.open && !isJoining) onClose(undefined);
      }}
    >
      <DialogSurface style={{ maxWidth: '420px' }}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!password || isJoining) return;
            setIsJoining(true);
            setError(null);
            try {
              await onJoin(password);
              onClose(undefined);
            } catch (error) {
              setError(error instanceof Error ? error.message : t('join.error.failed'));
            } finally {
              setIsJoining(false);
            }
          }}
        >
          <DialogBody>
            <DialogTitle>{t('join.passwordDialog.title', { name: userName })}</DialogTitle>
            <DialogContent>
              <Field
                label={t('join.passwordDialog.password')}
                validationState={error ? 'error' : 'none'}
                validationMessage={error}
              >
                <Input
                  autoFocus
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(_ev, data) => setPassword(data.value)}
                />
              </Field>
            </DialogContent>

            <DialogActions>
              <Button
                appearance="secondary"
                disabled={isJoining}
                onClick={() => onClose(undefined)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={!password || isJoining}
              >
                {isJoining ? t('join.passwordDialog.joining') : t('join.passwordDialog.join')}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
