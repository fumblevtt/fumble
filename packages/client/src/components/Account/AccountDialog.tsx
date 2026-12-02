import { accountClient } from '@client/api/clients/account';
import { useAccountProfile } from '@client/api/account/useProfile';
import { queryKeys } from '@client/api/queryKeys';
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
  makeStyles,
  MessageBar,
  MessageBarBody,
  Text,
  tokens,
} from '@fluentui/react-components';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  surface: { maxWidth: '480px' },
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  email: { overflowWrap: 'anywhere' },
});

interface Account {
  name: string;
  email: string;
  hasPassword: boolean;
}

function AccountForm({ account, onClose }: { account: Account; onClose: () => void }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [name, setName] = useState(account.name);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const changesPassword = password !== '';
  const nameMissing = !name.trim();
  const mismatch = password !== confirmPassword;
  const currentMissing = changesPassword && !currentPassword;

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await accountClient.auth.me.patch({
        name: name.trim(),
        ...(changesPassword && { password, confirmPassword, currentPassword }),
      });
      if (error) {
        throw new Error(t(error.status === 401 ? 'account.wrongPassword' : 'account.saveFailed'));
      }
    },
    onSuccess: async () => {
      // The lobby shows the name in the header and on room cards.
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.me });
      void queryClient.invalidateQueries({ queryKey: queryKeys.account.rooms });
      onClose();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (nameMissing || mismatch || currentMissing) return;
    save.mutate();
  };

  return (
    <form
      noValidate
      onSubmit={submit}
    >
      <DialogBody>
        <DialogTitle>{t('account.title')}</DialogTitle>
        <DialogContent className={classes.content}>
          {save.error && (
            <MessageBar
              layout="multiline"
              intent="error"
            >
              <MessageBarBody>{save.error.message}</MessageBarBody>
            </MessageBar>
          )}
          <Field
            label={t('account.name')}
            required
            validationState={submitted && nameMissing ? 'error' : undefined}
            validationMessage={
              submitted && nameMissing ? t('auth.register.nameRequired') : undefined
            }
          >
            <Input
              value={name}
              maxLength={100}
              onChange={(_, data) => setName(data.value)}
            />
          </Field>
          {/* The email identifies the account: it is shown, never changed here. */}
          <Field label={t('auth.email')}>
            <Text className={classes.email}>{account.email}</Text>
          </Field>
          {account.hasPassword && (
            <>
              <Field label={t('account.newPassword')}>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(_, data) => setPassword(data.value)}
                />
              </Field>
              {password && (
                <Field
                  label={t('auth.register.confirmPassword')}
                  validationState={submitted && mismatch ? 'error' : undefined}
                  validationMessage={
                    submitted && mismatch ? t('auth.register.passwordMismatch') : undefined
                  }
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(_, data) => setConfirmPassword(data.value)}
                  />
                </Field>
              )}
              {changesPassword && (
                <Field
                  label={t('account.currentPassword')}
                  required
                  validationState={submitted && currentMissing ? 'error' : undefined}
                  validationMessage={
                    submitted && currentMissing ? t('account.currentPasswordRequired') : undefined
                  }
                >
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(_, data) => setCurrentPassword(data.value)}
                  />
                </Field>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            appearance="secondary"
            onClick={onClose}
          >
            {t('common.cancel')}
          </Button>
          <Button
            appearance="primary"
            type="submit"
            disabled={save.isPending}
          >
            {t('common.save')}
          </Button>
        </DialogActions>
      </DialogBody>
    </form>
  );
}

/** Name for everyone; a new password only for accounts that sign in with one. */
export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const classes = useStyles();
  const { data: account } = useAccountProfile();
  return (
    <Dialog
      open={open && !!account}
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface className={classes.surface}>
        {account && (
          <AccountForm
            account={account}
            onClose={onClose}
          />
        )}
      </DialogSurface>
    </Dialog>
  );
}
