import { RoomSocketProvider } from '@client/api/socket/RoomSocketProvider';
import { App } from '@client/features/board/components/App';
import { RoomConnectionLoading } from '@client/features/rooms/components/RoomJoin/RoomConnectionLoading';
import { isRoomAdmin } from '@fumblevtt/shared';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { requirePlayerProfile } from './-profile';

export const Route = createFileRoute('/room/$id/scene/$sceneId')({
  beforeLoad: async ({ params }) => {
    const profile = await requirePlayerProfile(params.id);
    if (!isRoomAdmin(profile.permission)) throw redirect({ to: '/room/$id', params });
  },
  component: RouteComponent,
});

function RouteComponent() {
  const { id, sceneId } = Route.useParams();
  const navigate = useNavigate();

  const followServer = (next: string | null) => {
    if (!next) return;
    void navigate({ to: '/room/$id/scene/$sceneId', params: { id, sceneId: next }, replace: true });
  };

  return (
    <RoomSocketProvider
      id={id}
      sceneId={sceneId}
      onSceneChange={followServer}
    >
      {({ isReady }) => (isReady ? <App /> : <RoomConnectionLoading />)}
    </RoomSocketProvider>
  );
}
