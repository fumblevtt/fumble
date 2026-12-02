import { accountClient } from '@client/api/clients/account';
import { queryKeys } from '@client/api/queryKeys';
import { RouterLink } from '@client/components/router/RouterLink';
import { queryClient } from '@client/lib/queryClient';
import { isNullOrWhitespace } from '@fumblevtt/shared';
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
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useAuthStyles } from './Auth.styles';
import { AuthLayout } from './AuthLayout';
import { OAuthButtons } from './OAuthButtons';

const REGISTER_ERRORS: Record<number, string> = {
  400: 'auth.register.passwordMismatch',
  403: 'auth.register.signUpClosed',
  409: 'auth.register.emailTaken',
};

export function RegisterForm() {
  const { t } = useTranslation();
  const classes = useAuthStyles();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
    onSubmit: async ({ value }) => {
      setError(null);
      const { error } = await accountClient.auth.register.post({
        ...value,
        name: value.name.trim(),
      });
      if (error) {
        setError(t(REGISTER_ERRORS[error.status as number] ?? 'auth.register.failed'));
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.account.me });
      return navigate({ to: '/' });
    },
  });

  return (
    <AuthLayout
      title={t('auth.register.title')}
      footer={
        <Body1>
          <Trans
            i18nKey="auth.register.footer"
            components={{ loginLink: <RouterLink to="/login" /> }}
          />
        </Body1>
      }
    >
      <form
        className={classes.form}
        onSubmit={(e) => {
          e.preventDefault();
          return form.handleSubmit();
        }}
      >
        {error && (
          <MessageBar
            layout="multiline"
            intent="error"
          >
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}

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
                autoFocus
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
              {isSubmitting ? t('auth.register.submitting') : t('auth.register.submit')}
            </Button>
          )}
        </form.Subscribe>
      </form>
      <OAuthButtons />
    </AuthLayout>
  );
}
