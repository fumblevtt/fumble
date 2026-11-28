import { roomsCollection } from '@client/features/rooms/api/rooms';
import {
  Button,
  CounterBadge,
  Dialog,
  SearchBox,
  Skeleton,
  SkeletonItem,
  Subtitle1,
} from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import {
  caseWhen,
  concat,
  gte,
  ilike,
  type InitialQueryBuilder,
  useLiveQuery,
} from '@tanstack/react-db';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { RoomCardDialogForm } from '../RoomCard/RoomCardDialogForm';
import { getNextGameInfo, startOfDay } from '../RoomCard/RoomCard.utils';
import { NextSessionBanner } from './NextSessionBanner';
import { useRoomLobbyStyles } from './RoomLobby.styles';
import { RoomLobbyEmpty } from './RoomLobbyEmpty';
import { RoomSection } from './RoomSection';

const SKELETON_COUNT = 3;

function sortedRoomsQuery(q: InitialQueryBuilder, today: Date) {
  return q
    .from({ room: roomsCollection })
    .orderBy(({ room }) => caseWhen(gte(room.nextGameAt, today), room.nextGameAt), {
      nulls: 'last',
    })
    .orderBy(({ room }) => room.name, { stringSort: 'locale', localeOptions: { numeric: true } });
}

export function RoomLobby() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const classes = useRoomLobbyStyles();
  const [today] = useState(() => startOfDay(new Date()));
  const { data: rooms, isLoading } = useLiveQuery((q) => sortedRoomsQuery(q, today));

  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState('');
  const trimmedQuery = query.trim();
  const { data: visibleRooms } = useLiveQuery((q) =>
    sortedRoomsQuery(q, today).where(({ room }) =>
      ilike(concat(room.name, ' ', room.description), `%${trimmedQuery}%`),
    ),
  );

  const upNext = rooms[0];
  const upNextGame = upNext && getNextGameInfo(upNext.nextGameAt, language);
  const hasRooms = rooms.length > 0;

  return (
    <div className={classes.page}>
      <AppHeader />

      <main className={classes.main}>
        <div className={classes.content}>
          {upNextGame && (
            <NextSessionBanner
              room={upNext}
              nextGame={upNextGame}
            />
          )}

          <div className={classes.sectionHeader}>
            <Subtitle1
              as="h1"
              className={classes.sectionTitle}
            >
              {t('lobby.title')}
              {hasRooms && (
                <CounterBadge
                  count={rooms.length}
                  appearance="ghost"
                  color="informative"
                  overflowCount={999}
                />
              )}
            </Subtitle1>
            <div className={classes.sectionActions}>
              {hasRooms && (
                <SearchBox
                  className={classes.search}
                  placeholder={t('lobby.search')}
                  aria-label={t('lobby.search')}
                  value={query}
                  onChange={(_ev, data) => setQuery(data.value)}
                />
              )}
              <Button
                appearance="primary"
                icon={<Add20Regular />}
                onClick={() => setCreateOpen(true)}
              >
                {t('lobby.newRoom')}
              </Button>
            </div>
          </div>

          {isLoading && (
            <div
              className={classes.grid}
              aria-busy
              aria-label={t('lobby.loading')}
            >
              {Array.from({ length: SKELETON_COUNT }, (_, i) => (
                <Skeleton
                  key={i}
                  className={classes.skeletonCard}
                >
                  <SkeletonItem className={classes.skeletonCover} />
                  <SkeletonItem
                    size={16}
                    style={{ width: '60%' }}
                  />
                  <SkeletonItem
                    size={12}
                    style={{ width: '85%' }}
                  />
                </Skeleton>
              ))}
            </div>
          )}
          {!isLoading && !hasRooms && (
            <RoomLobbyEmpty
              variant="no-rooms"
              onCreate={() => setCreateOpen(true)}
            />
          )}
          {!isLoading && hasRooms && visibleRooms.length === 0 && (
            <RoomLobbyEmpty
              variant="no-matches"
              query={trimmedQuery}
              onClear={() => setQuery('')}
            />
          )}
          {!isLoading && (
            <>
              <RoomSection
                section="own"
                title={t('lobby.ownRooms')}
                rooms={visibleRooms.filter((room) => room.isCreator)}
              />
              <RoomSection
                section="joined"
                title={t('lobby.joinedRooms')}
                rooms={visibleRooms.filter((room) => !room.isCreator)}
              />
            </>
          )}
        </div>
      </main>

      <Dialog
        modalType="non-modal"
        open={createOpen}
        onOpenChange={(_event, data) => setCreateOpen(data.open)}
      >
        <RoomCardDialogForm onOpenChange={(_event, data) => setCreateOpen(data.open)} />
      </Dialog>
    </div>
  );
}
