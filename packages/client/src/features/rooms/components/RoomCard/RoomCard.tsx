import { Caption1, Card, CardHeader, CardPreview, Text } from '@fluentui/react-components';
import { CalendarLtr16Regular, Person16Regular } from '@fluentui/react-icons';
import type { Transaction } from '@tanstack/db';
import { useRouter } from '@tanstack/react-router';
import type { RoomListItemDTO } from '@server/modules/room/model';
import { useTranslation } from 'react-i18next';
import { useRoomCardStyles } from './RoomCard.styles';
import { getNextGameInfo } from '@client/utils/nextGame';
import { RoomActions } from './RoomActions';
import { RoomCover } from './RoomCover';

export interface RoomCardProps {
  room: RoomListItemDTO;
  onDelete: (roomId: string) => Transaction;
  creatorName?: string | null;
}

export function RoomCard({ room, onDelete, creatorName }: RoomCardProps) {
  const { t, i18n } = useTranslation();
  const classes = useRoomCardStyles();
  const router = useRouter();

  const nextGame = getNextGameInfo(room.nextGameAt, i18n.resolvedLanguage);
  const openRoom = () => router.navigate({ to: `/room/$id/join`, params: { id: room.id } });

  return (
    <Card
      className={classes.card}
      focusMode="tab-only"
      aria-label={t('roomCard.open', { name: room.name })}
      onMouseEnter={() => router.preloadRoute({ to: `/room/$id/join`, params: { id: room.id } })}
      onClick={(e) => {
        if (e.target instanceof Node && e.currentTarget.contains(e.target)) void openRoom();
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          void openRoom();
        }
      }}
    >
      <CardPreview>
        <RoomCover
          image={room.image}
          style={{ height: 'auto' }}
        />
      </CardPreview>

      <CardHeader
        header={
          <Text
            as="h3"
            weight="semibold"
            className={classes.name}
          >
            {room.name}
          </Text>
        }
        description={
          nextGame || creatorName ? (
            <div className={classes.details}>
              {nextGame && (
                <Caption1 className={classes.detail}>
                  <CalendarLtr16Regular aria-hidden />
                  {nextGame.longLabel}
                </Caption1>
              )}
              {creatorName && (
                <Caption1 className={classes.detail}>
                  <Person16Regular aria-hidden />
                  {t('roomCard.createdBy', { name: creatorName })}
                </Caption1>
              )}
            </div>
          ) : undefined
        }
        action={
          <RoomActions
            room={room}
            onDelete={onDelete}
          />
        }
      />

      {room.description && <p className={classes.description}>{room.description}</p>}
    </Card>
  );
}
