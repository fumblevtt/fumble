import { Caption1, mergeClasses } from '@fluentui/react-components';
import type { Transaction } from '@tanstack/db';
import { Link, useRouter } from '@tanstack/react-router';
import type { RoomListItemDTO } from '@server/modules/room/model';
import { useTranslation } from 'react-i18next';
import { RoomActions } from '../RoomCard/RoomActions';
import { RoomCover } from '../RoomCard/RoomCover';
import { formatDaysAway, getNextGameInfo } from '@client/utils/nextGame';
import { useRoomListStyles } from './RoomList.styles';

const SOON_DAYS = 7;

export interface RoomListProps {
  rooms: RoomListItemDTO[];
  onDelete: (roomId: string) => Transaction;
}

export function RoomList({ rooms, onDelete }: RoomListProps) {
  const { t } = useTranslation();
  const classes = useRoomListStyles();

  return (
    <div
      className={classes.list}
      role="list"
    >
      <Caption1
        className={classes.header}
        aria-hidden
      >
        <span />
        <span>{t('lobby.list.room')}</span>
        <span>{t('lobby.list.nextGame')}</span>
        <span>{t('lobby.list.createdBy')}</span>
        <span />
      </Caption1>
      {rooms.map((room) => (
        <RoomRow
          key={room.id}
          room={room}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

function RoomRow({
  room,
  onDelete,
}: {
  room: RoomListItemDTO;
  onDelete: RoomListProps['onDelete'];
}) {
  const { t, i18n } = useTranslation();
  const classes = useRoomListStyles();
  const router = useRouter();
  const language = i18n.resolvedLanguage;
  const nextGame = getNextGameInfo(room.nextGameAt, language);
  const nextGameLabel =
    nextGame && `${nextGame.shortLabel} · ${formatDaysAway(nextGame.daysAway, language)}`;
  const creator = room.isCreator ? t('lobby.list.you') : room.creatorName;
  const route = { to: '/room/$id/join', params: { id: room.id } } as const;

  return (
    <div
      className={classes.row}
      role="listitem"
      onMouseEnter={() => router.preloadRoute(route)}
      onClick={(e) => {
        if (e.target instanceof Node && e.currentTarget.contains(e.target))
          void router.navigate(route);
      }}
    >
      <RoomCover
        image={room.image}
        className={classes.thumbnail}
      />
      <div className={classes.main}>
        <Link
          {...route}
          className={classes.name}
          onClick={(e) => e.stopPropagation()}
        >
          {room.name}
        </Link>
        {room.description && (
          <Caption1 className={classes.description}>{room.description}</Caption1>
        )}
        {nextGameLabel && <Caption1 className={classes.mobileMeta}>{nextGameLabel}</Caption1>}
      </div>
      <span
        className={mergeClasses(
          classes.cell,
          classes.when,
          nextGame !== null && nextGame.daysAway <= SOON_DAYS && classes.soon,
          !nextGame && classes.empty,
        )}
      >
        {nextGameLabel ?? '—'}
      </span>
      <span className={classes.cell}>{creator ?? '—'}</span>
      <RoomActions
        room={room}
        onDelete={onDelete}
      />
    </div>
  );
}
