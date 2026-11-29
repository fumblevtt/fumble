import { roomQueryOptions } from '@client/api/room/useRoom';
import { RoomSocketProvider } from '@client/api/socket/RoomSocketProvider';
import { App } from '@client/features/board/components/App';
import { queryClient } from '@client/lib/queryClient';
import { isRoomAdmin } from '@fumblevtt/shared';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { RoomConnectionLoading } from '@client/features/rooms/components/RoomJoin/RoomConnectionLoading';
import { requirePlayerProfile } from './-profile';

export const Route = createFileRoute('/room/$id/')({
  validateSearch: (search: Record<string, unknown>): { element?: string } =>
    typeof search.element === 'string' ? { element: search.element } : {},
  beforeLoad: async ({ params, search }) => {
    // Fresh, as it holds the scene shown last.
    const profile = await requirePlayerProfile(params.id, { fresh: true });
    if (!isRoomAdmin(profile.permission)) return;

    const sceneId =
      profile.sceneId ?? (await queryClient.query(roomQueryOptions(params.id))).activeSceneId;
    throw redirect({
      to: '/room/$id/scene/$sceneId',
      params: { id: params.id, sceneId },
      search,
      replace: true,
    });
  },
  component: RouteComponent,
});

function RouteComponent() {
  const id = Route.useParams({ select: (p) => p.id });

  return (
    <RoomSocketProvider id={id}>
      {({ isReady }) => (isReady ? <App /> : <RoomConnectionLoading />)}
    </RoomSocketProvider>
  );
}
