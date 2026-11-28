import { playerClient } from '@client/api/clients/player';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/s/$token')({
  component: () => null,
  beforeLoad: async ({ params: { token } }) => {
    const response = await playerClient.s({ token }).post();
    if (!response.data) throw redirect({ to: '/' });

    return redirect({ to: '/room/$id/join', params: { id: response.data } });
  },
});
