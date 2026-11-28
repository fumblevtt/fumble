import { isSetupRequired } from '@client/api/account/setupStatus';
import { isAuthenticated } from '@client/features/auth/utils/isAuthenticated';
import { RoomLobby } from '@client/features/rooms/components/RoomLobby/RoomLobby';
import { Welcome } from '@client/features/welcome/components/Welcome';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [{ title: 'FumbleVTT' }],
  }),
  beforeLoad: async () => {
    if (await isSetupRequired()) throw redirect({ to: '/setup' });
    return { authenticated: await isAuthenticated() };
  },
  component: RouteComponent,
});

function RouteComponent() {
  const authenticated = Route.useRouteContext({ select: (context) => context.authenticated });
  return authenticated ? <RoomLobby /> : <Welcome />;
}
