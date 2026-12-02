import { Body1, Button, mergeClasses, Subtitle1 } from '@fluentui/react-components';
import { Add20Regular, Search24Regular, Sparkle24Regular } from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { useRoomLobbyStyles } from './RoomLobby.styles';

export type RoomLobbyEmptyProps =
  | { variant: 'no-rooms'; onCreate: () => void }
  | { variant: 'no-matches'; query: string; onClear: () => void };

export function RoomLobbyEmpty(props: RoomLobbyEmptyProps) {
  const { t } = useTranslation();
  const classes = useRoomLobbyStyles();

  if (props.variant === 'no-matches') {
    return (
      <div className={classes.empty}>
        <span
          className={classes.emptyIcon}
          aria-hidden
        >
          <Search24Regular />
        </span>
        <Subtitle1 as="h2">{t('lobby.empty.noMatches', { query: props.query })}</Subtitle1>
        <Button
          appearance="secondary"
          onClick={props.onClear}
        >
          {t('lobby.empty.clearSearch')}
        </Button>
      </div>
    );
  }

  return (
    <div className={classes.empty}>
      <span
        className={classes.emptyIcon}
        aria-hidden
      >
        <Sparkle24Regular />
      </span>
      <Subtitle1 as="h2">{t('lobby.empty.title')}</Subtitle1>
      <Body1 className={mergeClasses(classes.muted, classes.emptyText)}>
        {t('lobby.empty.body')}
      </Body1>
      <Button
        appearance="primary"
        icon={<Add20Regular />}
        onClick={props.onCreate}
      >
        {t('lobby.empty.create')}
      </Button>
    </div>
  );
}
