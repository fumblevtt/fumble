import { Body1, Caption1Strong, Subtitle1 } from '@fluentui/react-components';
import { ChevronRight24Regular } from '@fluentui/react-icons';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { RoomDTO } from '@server/modules/room/model';
import { RoomCover } from '../RoomCard/RoomCover';
import { formatDaysAway, type NextGameInfo } from '../RoomCard/RoomCard.utils';
import { useRoomLobbyStyles } from './RoomLobby.styles';

export interface NextSessionBannerProps {
  room: RoomDTO;
  nextGame: NextGameInfo;
}

export function NextSessionBanner({ room, nextGame }: NextSessionBannerProps) {
  const { t, i18n } = useTranslation();
  const classes = useRoomLobbyStyles();

  return (
    <Link
      to="/room/$id/join"
      params={{ id: room.id }}
      preload="intent"
      className={classes.banner}
      aria-label={`${t('lobby.banner.upNext')}: ${room.name}, ${nextGame.longLabel}`}
    >
      <RoomCover
        image={room.image}
        className={classes.bannerCover}
      />
      <div className={classes.bannerText}>
        <Caption1Strong className={classes.bannerEyebrow}>
          {t('lobby.banner.upNext')} · {formatDaysAway(nextGame.daysAway, i18n.resolvedLanguage)}
        </Caption1Strong>
        <Subtitle1 className={classes.bannerTitle}>{room.name}</Subtitle1>
        <Body1 className={classes.muted}>{nextGame.longLabel}</Body1>
      </div>
      <ChevronRight24Regular
        className={classes.bannerChevron}
        aria-hidden
      />
    </Link>
  );
}
