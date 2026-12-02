import { RoomSocketProvider } from '@client/api/socket/RoomSocketProvider';
import { makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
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
  // A single panel in its own window: nothing of the room's frame to sketch, so just what is happening.
  loading: { justifyContent: 'center', alignItems: 'center' },
});

export function StandalonePage({ roomId, children }: { roomId: string; children: ReactNode }) {
  const classes = useStyles();
  const { t } = useTranslation();
  return (
    <RoomSocketProvider
      id={roomId}
      sceneId={null}
    >
      {({ isReady }) =>
        isReady ? (
          <div className={classes.page}>{children}</div>
        ) : (
          <div
            className={`${classes.page} ${classes.loading}`}
            aria-busy="true"
          >
            <Spinner
              size="small"
              label={t('routes.room.connecting')}
              role="status"
            />
          </div>
        )
      }
    </RoomSocketProvider>
  );
}
