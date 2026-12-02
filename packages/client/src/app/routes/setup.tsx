import { isSetupRequired } from '@client/api/account/setupStatus';
import { SetupForm } from '@client/features/auth/components/SetupForm';
import i18n from '@client/lib/i18n';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/setup')({
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search.error === 'string' ? { error: search.error } : {},
  head: async () => {
    // The translations load asynchronously: the title waits for them.
    if (!i18n.isInitialized) await new Promise((resolve) => i18n.on('initialized', resolve));
    return { meta: [{ title: i18n.t('routes.setup.title') }] };
  },
  beforeLoad: async () => {
    if (!(await isSetupRequired())) throw redirect({ to: '/login' });
  },
  component: SetupForm,
});
