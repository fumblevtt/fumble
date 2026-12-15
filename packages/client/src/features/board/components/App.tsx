import { makeStyles, tokens } from '@fluentui/react-components';
import { BoardSidebar } from './BoardSidebar';
import { BoardWorkspace } from './BoardWorkspace';
import { UserSettingsHost } from '@client/features/user-settings/components/UserSettings';
import { useRoomAudio } from '@client/features/audio/hooks/useRoomAudio';
import { useReleaseSelection } from '../hooks/useReleaseSelection';

const useStyles = makeStyles({
  container: {
    display: 'flex',
    width: '100vw',
    maxWidth: '100vw',
    height: '100vh',
    overflow: 'hidden',
    // Not Background3: in light theme that equals Fluent's subtle hover, which would vanish on it.
    backgroundColor: tokens.colorNeutralBackground2,
  },
});

function RoomAudio() {
  useRoomAudio();
  return null;
}

export function App({ standalone = false }: { standalone?: boolean }) {
  const classes = useStyles();
  useReleaseSelection();

  return (
    <div className={classes.container}>
      {!standalone && (
        <>
          <RoomAudio />
          <BoardSidebar />
        </>
      )}
      <BoardWorkspace standalone={standalone} />
      <UserSettingsHost />
    </div>
  );
}
