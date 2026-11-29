import { makeStyles } from '@fluentui/react-components';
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
  useRoomAudio();

  return (
    <div className={classes.container}>
      <BoardSidebar />
      <BoardWorkspace />
      <UserSettingsHost />
    </div>
  );
}
