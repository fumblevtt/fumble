import { allRoomsCollection } from '@client/features/rooms/api/rooms';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import {
  mergeClasses,
  Button,
  CounterBadge,
  Dialog,
  SearchBox,
  Spinner,
  Subtitle1,
} from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { concat, ilike, useLiveQuery } from '@tanstack/react-db';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RoomCard } from '../../rooms/components/RoomCard/RoomCard';
import { RoomCardDialogForm } from '../../rooms/components/RoomCard/RoomCardDialogForm';
import { useRoomLobbyStyles } from '../../rooms/components/RoomLobby/RoomLobby.styles';
import { RoomLobbyEmpty } from '../../rooms/components/RoomLobby/RoomLobbyEmpty';

export function AdminRooms() {
  const { t } = useTranslation();
  const classes = useRoomLobbyStyles();
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState('');
  const trimmedQuery = query.trim();

  const { data: rooms, isLoading } = useLiveQuery((q) =>
    q
      .from({ room: allRoomsCollection })
      .orderBy(({ room }) => room.name, { stringSort: 'locale', localeOptions: { numeric: true } }),
  );
  const { data: visibleRooms } = useLiveQuery((q) =>
    q
      .from({ room: allRoomsCollection })
      .where(({ room }) =>
        ilike(concat(room.name, ' ', room.description, ' ', room.creatorName), `%${trimmedQuery}%`),
      )
      .orderBy(({ room }) => room.name, { stringSort: 'locale', localeOptions: { numeric: true } }),
  );
  const hasRooms = rooms.length > 0;

  return (
    <div className={classes.page}>
      <AppHeader />

      <main className={classes.main}>
        <div className={classes.content}>
          <div className={classes.toolbar}>
            <div className={classes.titleRow}>
              <Subtitle1
                as="h1"
                className={classes.sectionTitle}
              >
                {t('admin.rooms.title')}
                {hasRooms && (
                  <CounterBadge
                    count={rooms.length}
                    appearance="ghost"
                    color="informative"
                    overflowCount={999}
                  />
                )}
              </Subtitle1>
              <Button
                appearance="primary"
                icon={<Add20Regular />}
                onClick={() => setCreateOpen(true)}
              >
                {t('lobby.newRoom')}
              </Button>
            </div>
            {hasRooms && (
              <div className={classes.filterRow}>
                <SearchBox
                  className={mergeClasses(classes.search, classes.searchEnd)}
                  placeholder={t('lobby.search')}
                  aria-label={t('lobby.search')}
                  value={query}
                  onChange={(_ev, data) => setQuery(data.value)}
                />
              </div>
            )}
          </div>

          {isLoading && <Spinner label={t('lobby.loading')} />}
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
          {!isLoading && visibleRooms.length > 0 && (
            <div className={classes.grid}>
              {visibleRooms.map((room) => (
                <RoomCard
                  key={room.id}
                  room={room}
                  creatorName={room.creatorName}
                  onDelete={(id) => allRoomsCollection.delete(id)}
                />
              ))}
            </div>
          )}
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
