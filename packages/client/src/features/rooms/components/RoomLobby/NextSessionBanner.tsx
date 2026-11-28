import { Body1, Button, Caption1, Subtitle1 } from '@fluentui/react-components';
import { ArrowRight20Regular, CalendarLtr24Regular } from '@fluentui/react-icons';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { RoomDTO } from '@server/modules/room/model';
import { formatDaysAway, type NextGameInfo } from '../RoomCard/RoomCard.utils';
import { useRoomLobbyStyles } from './RoomLobby.styles';

export interface NextSessionBannerProps {
  room: RoomDTO;
  nextGame: NextGameInfo;
}

export function NextSessionBanner({ room, nextGame }: NextSessionBannerProps) {
  const { t, i18n } = useTranslation();
  const classes = useRoomLobbyStyles();
  const router = useRouter();

  return (
    <section
      className={classes.banner}
      aria-label={t('lobby.banner.label')}
    >
      <span
        className={classes.bannerIcon}
        aria-hidden
      >
        <CalendarLtr24Regular />
      </span>
      <div className={classes.bannerText}>
        <Caption1 className={classes.bannerEyebrow}>{t('lobby.banner.upNext')}</Caption1>
        <Subtitle1 className={classes.bannerTitle}>{room.name}</Subtitle1>
        <Body1 className={classes.muted}>
          {nextGame.longLabel} · {formatDaysAway(nextGame.daysAway, i18n.resolvedLanguage)}
        </Body1>
      </div>
      <Button
        appearance="primary"
        icon={<ArrowRight20Regular />}
        iconPosition="after"
        onMouseEnter={() => router.preloadRoute({ to: `/room/$id/join`, params: { id: room.id } })}
        onClick={() => router.navigate({ to: `/room/$id/join`, params: { id: room.id } })}
      >
        {t('lobby.banner.open')}
      </Button>
    </section>
  );
}
