import { isAuthenticated } from '@client/features/auth/utils/isAuthenticated';
import { AccountSettings } from '@client/features/user-settings/components/AccountSettings';
import i18n from '@client/lib/i18n';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/settings')({
  head: async () => {
    // The translations load asynchronously: the title waits for them.
    if (!i18n.isInitialized) await new Promise((resolve) => i18n.on('initialized', resolve));
    return { meta: [{ title: i18n.t('routes.settings.title') }] };
  },
  beforeLoad: async () => {
    if (!(await isAuthenticated())) throw redirect({ to: '/login' });
  },
  component: AccountSettings,
});
