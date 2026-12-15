import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import {
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarGroup,
  MessageBarTitle,
  Spinner,
  tokens,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  group: {
    position: 'absolute',
    top: tokens.spacingVerticalM,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 2000,
  },
  banner: { boxShadow: tokens.shadow8 },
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

  // Always mounted, so the banner can animate out; an array, as the group rejects `false` children.
  return (
    <MessageBarGroup
      animate="both"
      className={classes.group}
    >
      {status === 'reconnecting'
        ? [
            <MessageBar
              key="reconnecting"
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
            </MessageBar>,
          ]
        : []}
    </MessageBarGroup>
  );
}
