import { RoomSocketProvider } from '@client/api/socket/RoomSocketProvider';
import { App } from '@client/features/board/components/App';
import { RoomConnectionLoading } from '@client/features/rooms/components/RoomJoin/RoomConnectionLoading';
import { useNavigate } from '@tanstack/react-router';

export function ScenePage({
  roomId,
  sceneId,
  popout,
}: {
  roomId: string;
  sceneId: string;
  popout: boolean;
}) {
  const navigate = useNavigate();

  const followServer = (next: string | null) => {
    if (!next) return;
    void navigate({
      to: popout ? '/room/$id/popout/scene/$sceneId' : '/room/$id/scene/$sceneId',
      params: { id: roomId, sceneId: next },
      replace: true,
    });
  };

  return (
    <RoomSocketProvider
      id={roomId}
      sceneId={sceneId}
      viewer={popout}
      onSceneChange={followServer}
    >
      {({ isReady }) => (isReady ? <App standalone={popout} /> : <RoomConnectionLoading />)}
    </RoomSocketProvider>
  );
}
