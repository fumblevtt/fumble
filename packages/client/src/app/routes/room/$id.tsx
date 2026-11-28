import { roomQueryOptions } from '@client/api/room/useRoom';
import { RoomProvider } from '@client/components/Room/RoomContext';
import { queryClient } from '@client/lib/queryClient';
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/room/$id')({
  loader: async ({ params }) => {
    try {
      return await queryClient.query(roomQueryOptions(params.id));
    } catch {
      throw redirect({ to: '/' });
    }
  },
  head: ({ loaderData }) =>
    loaderData ? { meta: [{ title: `FumbleVTT - ${loaderData.name}` }] } : {},
  component: RouteComponent,
});

function RouteComponent() {
  const roomId = Route.useParams({ select: (params) => params.id });
  return (
    <RoomProvider roomId={roomId}>
      <Outlet />
    </RoomProvider>
  );
}
