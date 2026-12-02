import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import {
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  tokens,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  banner: {
    position: 'absolute',
    top: tokens.spacingVerticalM,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 2000,
    boxShadow: tokens.shadow8,
  },
  body: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
});

export function ConnectionBanner() {
  const classes = useStyles();
  const { t } = useTranslation();
  const { status } = useRoomSocket();
  if (status !== 'reconnecting') return null;

  return (
    <MessageBar
      layout="multiline"
      className={classes.banner}
      intent="warning"
      politeness="assertive"
    >
      <MessageBarBody className={classes.body}>
        <Spinner size="extra-tiny" />
        <MessageBarTitle>{t('board.connection.lost')}</MessageBarTitle>
        {t('board.connection.reconnecting')}
      </MessageBarBody>
    </MessageBar>
  );
}
