import {
  Button,
  Dialog,
  SearchBox,
  Skeleton,
  SkeletonItem,
  Subtitle1,
  Toolbar,
  ToolbarRadioButton,
  ToolbarRadioGroup,
} from '@fluentui/react-components';
import { Add20Regular, Grid20Regular, TextBulletListLtr20Regular } from '@fluentui/react-icons';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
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
import { roomsCollection } from '@client/features/rooms/api/rooms';
import { type LobbyFilter, type LobbyView, useLobbyStore } from '@client/stores/lobby';
import { RoomCard } from '../RoomCard/RoomCard';
import { RoomCardDialogForm } from '../RoomCard/RoomCardDialogForm';
import { getNextGameInfo, startOfDay } from '../RoomCard/RoomCard.utils';
import { RoomList } from '../RoomList/RoomList';
import { type AgendaEntry, FILTER_LABELS, LobbySidebar } from './LobbySidebar';
import { NextSessionBanner } from './NextSessionBanner';
import { MOBILE_QUERY, useRoomLobbyStyles } from './RoomLobby.styles';
import { RoomLobbyEmpty } from './RoomLobbyEmpty';

const SKELETON_COUNT = 3;
const AGENDA_SIZE = 5;
const VIEWS: readonly LobbyView[] = ['grid', 'list'];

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
  const compact = useMediaQuery(MOBILE_QUERY);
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

  const storedFilter = useLobbyStore((state) => state.filter);
  const setFilter = useLobbyStore((state) => state.setFilter);
  const view = useLobbyStore((state) => state.view);
  const setView = useLobbyStore((state) => state.setView);

  const hasRooms = rooms.length > 0;
  const counts: Record<LobbyFilter, number> = {
    all: rooms.length,
    own: rooms.filter((room) => room.isCreator).length,
    joined: rooms.filter((room) => !room.isCreator).length,
  };
  const filter = counts[storedFilter] > 0 ? storedFilter : 'all';
  const filteredRooms = visibleRooms.filter(
    (room) => filter === 'all' || room.isCreator === (filter === 'own'),
  );
  const agenda = rooms
    .flatMap((room): AgendaEntry[] => {
      const nextGame = getNextGameInfo(room.nextGameAt, language);
      return nextGame ? [{ room, nextGame }] : [];
    })
    .slice(0, AGENDA_SIZE);
  const upNext = agenda[0];
  const onDelete = (id: string) => roomsCollection.delete(id);

  return (
    <div className={classes.page}>
      <AppHeader
        center={
          hasRooms ? (
            <SearchBox
              className={classes.headerSearch}
              appearance="filled-darker"
              placeholder={t('lobby.search')}
              aria-label={t('lobby.search')}
              value={query}
              onChange={(_ev, data) => setQuery(data.value)}
            />
          ) : undefined
        }
      />

      <main className={classes.main}>
        <div className={classes.layout}>
          <LobbySidebar
            filter={filter}
            counts={counts}
            showFilters={hasRooms}
            agenda={agenda}
            onFilterChange={setFilter}
            onCreate={() => setCreateOpen(true)}
          />

          <div className={classes.column}>
            {upNext && (
              <NextSessionBanner
                room={upNext.room}
                nextGame={upNext.nextGame}
              />
            )}

            <div className={classes.contentHeader}>
              <Subtitle1
                as="h1"
                className={classes.sectionTitle}
              >
                {t(FILTER_LABELS[filter])}
              </Subtitle1>
              <div className={classes.headerActions}>
                {hasRooms && (
                  <Toolbar
                    size="small"
                    aria-label={t('lobby.view.label')}
                    checkedValues={{ view: [view] }}
                    onCheckedValueChange={(_, { checkedItems }) => {
                      const picked = VIEWS.find((option) => option === checkedItems[0]);
                      if (picked) setView(picked);
                    }}
                  >
                    <ToolbarRadioGroup>
                      <ToolbarRadioButton
                        name="view"
                        value="grid"
                        appearance="subtle"
                        icon={<Grid20Regular />}
                        aria-label={t('lobby.view.grid')}
                      />
                      <ToolbarRadioButton
                        name="view"
                        value="list"
                        appearance="subtle"
                        icon={<TextBulletListLtr20Regular />}
                        aria-label={t('lobby.view.list')}
                      />
                    </ToolbarRadioGroup>
                  </Toolbar>
                )}
                {compact && (
                  <Button
                    appearance="primary"
                    icon={<Add20Regular />}
                    aria-label={t('lobby.newRoom')}
                    onClick={() => setCreateOpen(true)}
                  />
                )}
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
            {!isLoading && hasRooms && filteredRooms.length === 0 && (
              <RoomLobbyEmpty
                variant="no-matches"
                query={trimmedQuery}
                onClear={() => setQuery('')}
              />
            )}
            {!isLoading && filteredRooms.length > 0 && view === 'grid' && (
              <div className={classes.grid}>
                {filteredRooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    creatorName={room.isCreator ? undefined : room.creatorName}
                    onDelete={onDelete}
                  />
                ))}
              </div>
            )}
            {!isLoading && filteredRooms.length > 0 && view === 'list' && (
              <RoomList
                rooms={filteredRooms}
                onDelete={onDelete}
              />
            )}
          </div>
        </div>
      </main>

      <Dialog
        modalType="non-modal"
        open={createOpen}
        onOpenChange={(_event, data) => setCreateOpen(data.open)}
      >
        <RoomCardDialogForm onClose={() => setCreateOpen(false)} />
      </Dialog>
    </div>
  );
}
