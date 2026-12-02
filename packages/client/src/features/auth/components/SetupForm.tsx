import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { isNullOrWhitespace } from '@fumblevtt/shared';
import {
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
} from '@fluentui/react-components';
import { useForm } from '@tanstack/react-form';
import type { OAuthProvider } from '@fumblevtt/server';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStyles } from './Auth.styles';
import { oauthErrorKey } from '../utils/oauthErrors';
import { AuthLayout } from './AuthLayout';
import { OAuthButtons, oauthStartURL } from './OAuthButtons';

const SETUP_ERRORS: Record<number, string> = {
  400: 'auth.register.passwordMismatch',
  403: 'auth.setup.wrongCode',
  409: 'auth.setup.alreadyDone',
  429: 'auth.setup.tooManyAttempts',
};

export function SetupForm() {
  const { t } = useTranslation();
  const classes = useAuthStyles();
  const navigate = useNavigate();
  const { error: oauthError } = useSearch({ from: '/setup' });
  const [error, setError] = useState<string | null>(null);
  const message = error ?? (oauthError ? t(oauthErrorKey(oauthError)) : null);

  const form = useForm({
    defaultValues: {
      setupCode: '',
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
    onSubmit: async ({ value }) => {
      setError(null);
      const { error } = await accountClient.setup.post({ ...value, name: value.name.trim() });
      if (error) {
        setError(t(SETUP_ERRORS[error.status as number] ?? 'auth.setup.failed'));
        return;
      }
      queryClient.setQueryData(queryKeys.account.setup, { required: false });
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.me });
      return navigate({ to: '/' });
    },
  });

  const continueWith = async (provider: OAuthProvider) => {
    setError(null);
    const { error } = await accountClient.auth.oauth.setup.post({
      setupCode: form.getFieldValue('setupCode'),
    });
    if (error) {
      setError(t(SETUP_ERRORS[error.status as number] ?? 'auth.setup.failed'));
      return;
    }
    window.location.assign(oauthStartURL(provider));
  };

  return (
    <AuthLayout
      title={t('auth.setup.title')}
      subtitle={t('auth.setup.subtitle')}
    >
      <form
        className={classes.form}
        onSubmit={(e) => {
          e.preventDefault();
          return form.handleSubmit();
        }}
      >
        {message && (
          <MessageBar
            layout="multiline"
            intent="error"
          >
            <MessageBarBody>{message}</MessageBarBody>
          </MessageBar>
        )}

        <form.Field name="setupCode">
          {(field) => (
            <Field
              label={t('auth.setup.code')}
              hint={t('auth.setup.codeHint')}
              required
            >
              <Input
                size="large"
                value={field.state.value}
                onChange={(_, data) => field.handleChange(data.value)}
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
            </Field>
          )}
        </form.Field>

        <form.Field
          name="name"
          validators={{
            onBlur: ({ value }) =>
              isNullOrWhitespace(value) ? t('auth.register.nameRequired') : undefined,
          }}
        >
          {(field) => (
            <Field
              label={t('auth.register.name')}
              required
              validationState={field.state.meta.errors.length ? 'error' : undefined}
              validationMessage={field.state.meta.errors.join(', ') || undefined}
            >
              <Input
                size="large"
                value={field.state.value}
                onChange={(_, data) => field.handleChange(data.value)}
                onBlur={field.handleBlur}
                maxLength={100}
                autoComplete="nickname"
              />
            </Field>
          )}
        </form.Field>

        <form.Field name="email">
          {(field) => (
            <Field
              label={t('auth.email')}
              required
            >
              <Input
                type="email"
                size="large"
                value={field.state.value}
                onChange={(_, data) => field.handleChange(data.value)}
                placeholder={t('auth.emailPlaceholder')}
                autoComplete="email"
              />
            </Field>
          )}
        </form.Field>

        <form.Field name="password">
          {(field) => (
            <Field
              label={t('auth.password')}
              required
            >
              <Input
                type="password"
                size="large"
                value={field.state.value}
                onChange={(_, data) => field.handleChange(data.value)}
                autoComplete="new-password"
              />
            </Field>
          )}
        </form.Field>

        <form.Field
          name="confirmPassword"
          validators={{
            onChangeListenTo: ['password'],
            onChange: ({ value, fieldApi }) =>
              value && value !== fieldApi.form.getFieldValue('password')
                ? t('auth.register.passwordMismatch')
                : undefined,
          }}
        >
          {(field) => (
            <Field
              label={t('auth.register.confirmPassword')}
              required
              validationState={field.state.meta.errors.length ? 'error' : undefined}
              validationMessage={field.state.meta.errors.join(', ') || undefined}
            >
              <Input
                type="password"
                size="large"
                value={field.state.value}
                onChange={(_, data) => field.handleChange(data.value)}
                autoComplete="new-password"
              />
            </Field>
          )}
        </form.Field>

        <form.Subscribe
          selector={(state) => [
            state.isSubmitting,
            !state.canSubmit ||
              isNullOrWhitespace(state.values.setupCode) ||
              isNullOrWhitespace(state.values.name) ||
              !state.values.email ||
              !state.values.password ||
              !state.values.confirmPassword,
          ]}
        >
          {([isSubmitting, isIncomplete]) => (
            <Button
              className={classes.submit}
              type="submit"
              appearance="primary"
              size="large"
              disabled={isSubmitting || isIncomplete}
              icon={isSubmitting ? <Spinner size="tiny" /> : undefined}
            >
              {isSubmitting ? t('auth.setup.submitting') : t('auth.setup.submit')}
            </Button>
          )}
        </form.Subscribe>
      </form>
      <form.Subscribe selector={(state) => isNullOrWhitespace(state.values.setupCode)}>
        {(missingCode) => (
          <OAuthButtons
            onChoose={continueWith}
            disabled={missingCode}
          />
        )}
      </form.Subscribe>
    </AuthLayout>
  );
}
