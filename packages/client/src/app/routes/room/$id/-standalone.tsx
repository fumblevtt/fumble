import { RoomSocketProvider } from '@client/api/socket/RoomSocketProvider';
import { RoomConnectionLoading } from '@client/features/rooms/components/RoomJoin/RoomConnectionLoading';
import { makeStyles, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    width: '100vw',
    height: '100vh',
    overflow: 'auto',
    boxSizing: 'border-box',
    padding: '16px',
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

export function StandalonePage({ roomId, children }: { roomId: string; children: ReactNode }) {
  const classes = useStyles();
  return (
    <RoomSocketProvider
      id={roomId}
      sceneId={null}
    >
      {({ isReady }) =>
        isReady ? <div className={classes.page}>{children}</div> : <RoomConnectionLoading />
      }
    </RoomSocketProvider>
  );
}
