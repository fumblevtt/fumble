import { isSetupRequired } from '@client/api/account/setupStatus';
import { isAuthenticated } from '@client/features/auth/utils/isAuthenticated';
import { LoginForm } from '@client/features/auth/components/LoginForm';
import i18n from '@client/lib/i18n';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search.error === 'string' ? { error: search.error } : {},
  head: async () => {
    // The translations load asynchronously: the title waits for them.
    if (!i18n.isInitialized) await new Promise((resolve) => i18n.on('initialized', resolve));
    return { meta: [{ title: i18n.t('routes.login.title') }] };
  },
  beforeLoad: async () => {
    if (await isSetupRequired()) throw redirect({ to: '/setup' });
    if (await isAuthenticated()) throw redirect({ to: '/' });
  },
  component: LoginForm,
});
