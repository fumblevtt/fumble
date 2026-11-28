import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { isRoomAdmin, Layers } from '@fumblevtt/shared';
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import { useState } from 'react';
import { BoardSidebar } from './BoardSidebar';
import { BoardWorkspace } from './BoardWorkspace';
import { UserSettingsHost } from '@client/features/user-settings/components/UserSettings';
import { useRoomAudio } from '@client/features/audio/hooks/useRoomAudio';

const useStyles = makeStyles({
  container: {
    display: 'flex',
    width: '100vw',
    maxWidth: '100vw',
    height: '100vh',
    overflow: 'hidden',
  },
});

export function App() {
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: user } = usePlayerProfile(roomId);
  const [activeLayer, setActiveLayer] = useState<Layers>(Layers.Token);
  useRoomAudio();
  return (
    <div
      className={mergeClasses(
        `main-app permission-${isRoomAdmin(user?.permission) ? 'admin' : 'user'}`,
        classes.container,
      )}
    >
      <BoardSidebar
        activeLayer={activeLayer}
        onLayerChange={setActiveLayer}
      />
      <BoardWorkspace activeLayer={activeLayer} />
      <UserSettingsHost />
    </div>
  );
}
