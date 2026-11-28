import { authOptionsQueryOptions } from '@client/api/account/useAuthOptions';
import { isAuthenticated } from '@client/features/auth/utils/isAuthenticated';
import { queryClient } from '@client/lib/queryClient';
import { RegisterForm } from '@client/features/auth/components/RegisterForm';
import i18n from '@client/lib/i18n';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/register')({
  head: async () => {
    // The translations load asynchronously: the title waits for them.
    if (!i18n.isInitialized) await new Promise((resolve) => i18n.on('initialized', resolve));
    return { meta: [{ title: i18n.t('routes.register.title') }] };
  },
  beforeLoad: async () => {
    if (await isAuthenticated()) throw redirect({ to: '/' });
    const { signUpEnabled } = await queryClient.query(authOptionsQueryOptions);
    if (!signUpEnabled) throw redirect({ to: '/login' });
  },
  component: RegisterForm,
});
