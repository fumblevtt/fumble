import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';
import { RouterLink } from '@client/components/router/RouterLink';
import { queryClient } from '@client/lib/queryClient';
import {
  Body1,
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
} from '@fluentui/react-components';
import { useForm } from '@tanstack/react-form';
import type { OAuthErrorCode } from '@fumblevtt/server';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useAuthStyles } from './Auth.styles';
import { AuthLayout } from './AuthLayout';
import { OAuthButtons } from './OAuthButtons';
import { useAuthOptions } from '@client/api/account/useAuthOptions';

const LOGIN_ERRORS: Record<number, string> = {
  401: 'auth.login.wrongCredentials',
  429: 'auth.login.tooManyAttempts',
};

const OAUTH_ERRORS: Record<OAuthErrorCode, string> = {
  email_in_use: 'auth.oauth.emailInUse',
  oauth_failed: 'auth.oauth.failed',
  signup_closed: 'auth.oauth.signUpClosed',
};

const isOAuthErrorCode = (code: string): code is OAuthErrorCode => code in OAUTH_ERRORS;

export function LoginForm() {
  const { t } = useTranslation();
  const classes = useAuthStyles();
  const navigate = useNavigate();
  const { error: oauthError } = useSearch({ from: '/login' });
  const signUpEnabled = useAuthOptions().data?.signUpEnabled ?? false;
  const [error, setError] = useState<string | null>(null);
  const message =
    error ??
    (oauthError
      ? t(OAUTH_ERRORS[isOAuthErrorCode(oauthError) ? oauthError : 'oauth_failed'])
      : null);

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    onSubmit: async ({ value }) => {
      setError(null);
      const { error } = await accountClient.auth.login.post(value);
      if (error) {
        setError(t(LOGIN_ERRORS[error.status as number] ?? 'auth.login.failed'));
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.me });
      return navigate({ to: '/' });
    },
  });

  return (
    <AuthLayout
      title={t('auth.login.title')}
      footer={
        signUpEnabled ? (
          <Body1>
            <Trans
              i18nKey="auth.login.footer"
              components={{ registerLink: <RouterLink to="/register" /> }}
            />
          </Body1>
        ) : undefined
      }
    >
      <form
        className={classes.form}
        onSubmit={(e) => {
          e.preventDefault();
          return form.handleSubmit();
        }}
      >
        {message && (
          <MessageBar intent="error">
            <MessageBarBody>{message}</MessageBarBody>
          </MessageBar>
        )}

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
                autoFocus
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
                autoComplete="current-password"
              />
            </Field>
          )}
        </form.Field>

        <form.Subscribe
          selector={(state) => [state.isSubmitting, !state.values.email || !state.values.password]}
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
              {isSubmitting ? t('auth.login.submitting') : t('auth.login.submit')}
            </Button>
          )}
        </form.Subscribe>
      </form>
      <OAuthButtons />
    </AuthLayout>
  );
}
