import { accountProfileQueryOptions } from '@client/api/account/useProfile';
import { AdminRooms } from '@client/features/admin/components/AdminRooms';
import i18n from '@client/lib/i18n';
import { queryClient } from '@client/lib/queryClient';
import { AccountPermission } from '@fumblevtt/shared';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/admin')({
  head: async () => {
    // The translations load asynchronously: the title waits for them.
    if (!i18n.isInitialized) await new Promise((resolve) => i18n.on('initialized', resolve));
    return { meta: [{ title: i18n.t('routes.admin.title') }] };
  },
  beforeLoad: async () => {
    const profile = await queryClient.query(accountProfileQueryOptions).catch(() => null);
    if (profile?.permission !== AccountPermission.Admin) throw redirect({ to: '/' });
  },
  component: AdminRooms,
});
