import { mutationKeys } from '@client/api/mutationKeys';
import { clearPlayerSession } from '@client/api/player/session';
import { playerClient } from '@client/api/clients/player';
import { useAccountProfile } from '@client/api/account/useProfile';
import { useRoom } from '@client/api/room/useRoom';
import { roomUsersQueryOptions } from '@client/api/room/useRoomUsers';
import { RouterBreadcrumbButton } from '@client/components/router/RouterLink';
import {
  AvatarGroup,
  AvatarGroupItem,
  Body1,
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Button,
  Caption1Strong,
  FluentProvider,
  mergeClasses,
  partitionAvatarGroupItems,
  SearchBox,
  Spinner,
  Subtitle1,
  Title1,
  webDarkTheme,
} from '@fluentui/react-components';
import { CalendarLtr16Regular } from '@fluentui/react-icons';
import { isRoomAdmin } from '@fumblevtt/shared';
import type { PlayerDTO } from '@server/modules/player/model';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { useLobbyUpdates } from '@client/api/socket/useLobbyUpdates';
import { userAvatarProps } from '@client/utils/userAppearance';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { getRoomImageSrc } from '@client/utils/roomImage';
import { formatDaysAway, getNextGameInfo } from '../RoomCard/RoomCard.utils';
import { showToast } from '@client/components/Toast/toast.service';
import { JoinPasswordInline } from './JoinPasswordInline';
import { JoinSeat } from './JoinSeat';
import { MOBILE_QUERY, useRoomJoinStyles } from './RoomJoin.styles';

const SEARCH_THRESHOLD = 8;
const MOBILE_VISIBLE_PLAYERS = 8;
const PLAYING_NOW_INLINE = 4;
const LONG_DESCRIPTION = 240;

class JoinError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const matchesQuery = (user: PlayerDTO, query: string) =>
  `${user.name} ${user.alias ?? ''}`.toLocaleLowerCase().includes(query);

const JOIN_ERRORS: Record<number, string> = {
  401: 'join.error.wrongPassword',
  409: 'join.error.inUse',
  429: 'join.error.tooManyAttempts',
};

export interface RoomJoinProps {
  roomId: string;
}

export function RoomJoin({ roomId }: RoomJoinProps) {
  const { t, i18n } = useTranslation();
  const classes = useRoomJoinStyles();
  const navigate = useNavigate();

  const { data: me } = useAccountProfile();
  const { data: room, isLoading } = useRoom(roomId);
  const { data: users = [], refetch: refetchUsers } = useQuery(roomUsersQueryOptions(roomId));
  useLobbyUpdates(roomId);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [query, setQuery] = useState('');
  const [showAllPlayers, setShowAllPlayers] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const pendingUser = users.find((user) => user.id === pendingUserId && !user.isOnline);

  const joinRoom = useMutation({
    mutationKey: mutationKeys.room(roomId).join,
    mutationFn: async ({ id, password }: { id: string; password?: string }) => {
      const { response } = await playerClient.rooms({ id: roomId }).join.post({ id, password });
      if (!response.ok) {
        throw new JoinError(
          response.status,
          t(JOIN_ERRORS[response.status] ?? 'join.error.failed'),
        );
      }
    },
    onSuccess: () => {
      // A new session: nothing of the previous player's, e.g. their rights, may carry over.
      clearPlayerSession(roomId);
      return navigate({ to: '/room/$id', params: { id: roomId } });
    },
  });

  const selectUser = (user: PlayerDTO) => {
    joinRoom.reset();
    if (user.isPasswordProtected) {
      setPendingUserId((current) => (current === user.id ? null : user.id));
      return;
    }
    setPendingUserId(null);
    joinRoom.mutate(
      { id: user.id },
      {
        onError: async (error) => {
          const { data: fresh } = await refetchUsers();
          const refreshed = fresh?.find((candidate) => candidate.id === user.id);
          if (refreshed?.isPasswordProtected && !refreshed.isOnline) {
            setPendingUserId(refreshed.id);
            return;
          }
          showToast({ intent: 'error', title: t('join.error.toast'), text: error.message });
        },
      },
    );
  };

  const joinWithPassword = async (user: PlayerDTO, password: string) => {
    try {
      await joinRoom.mutateAsync({ id: user.id, password });
    } catch (error) {
      if (!(error instanceof JoinError) || error.status !== 401) void refetchUsers();
      throw error;
    }
  };

  const nextGame = getNextGameInfo(room?.nextGameAt, i18n.resolvedLanguage);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const showSearch = users.length > SEARCH_THRESHOLD;
  const playingNow = users.filter((user) => user.isOnline);
  const pickable = users.filter((user) => !user.isOnline && matchesQuery(user, normalizedQuery));
  const gamemasters = pickable.filter((user) => isRoomAdmin(user.permission));
  const players = pickable.filter((user) => !isRoomAdmin(user.permission));
  const capPlayers =
    isMobile && !showAllPlayers && !normalizedQuery && players.length > MOBILE_VISIBLE_PLAYERS + 1;
  const visiblePlayers = capPlayers ? players.slice(0, MOBILE_VISIBLE_PLAYERS) : players;
  const hiddenPlayers = players.slice(visiblePlayers.length);
  const { inlineItems: playingInline } = partitionAvatarGroupItems({
    items: playingNow,
    layout: 'stack',
    maxInlineItems: PLAYING_NOW_INLINE,
  });
  const longDescription = (room?.description?.length ?? 0) > LONG_DESCRIPTION;

  const renderSeats = (seats: PlayerDTO[]) =>
    seats.map((user) => (
      <JoinSeat
        key={user.id}
        user={user}
        compact={isMobile}
        selected={user.id === pendingUser?.id}
        dimmed={pendingUser !== undefined && user.id !== pendingUser.id}
        onSelect={selectUser}
      />
    ));

  const passwordPrompt = (user: PlayerDTO) => (
    <JoinPasswordInline
      key={user.id}
      user={user}
      roomName={room?.name ?? ''}
      onJoin={(password) => joinWithPassword(user, password)}
      onCancel={() => setPendingUserId(null)}
    />
  );

  return (
    <FluentProvider
      theme={webDarkTheme}
      className={mergeClasses(classes.page, classes.stagePage)}
    >
      <AppHeader>
        {room && (
          <Breadcrumb aria-label={t('join.breadcrumb')}>
            {me && (
              <>
                <BreadcrumbItem>
                  <RouterBreadcrumbButton to="/">{t('join.rooms')}</RouterBreadcrumbButton>
                </BreadcrumbItem>
                <BreadcrumbDivider />
              </>
            )}
            <BreadcrumbItem>
              <BreadcrumbButton
                current
                className={classes.breadcrumbCurrent}
              >
                <span className={classes.truncate}>{room.name}</span>
              </BreadcrumbButton>
            </BreadcrumbItem>
          </Breadcrumb>
        )}
      </AppHeader>

      <main className={classes.main}>
        {room?.image && (
          <div
            className={classes.backdrop}
            style={{ backgroundImage: `url("${getRoomImageSrc(room.image)}")` }}
            aria-hidden
          />
        )}

        {isLoading && (
          <div className={classes.centered}>
            <Spinner label={t('join.loading')} />
          </div>
        )}

        {!isLoading && !room && (
          <div className={classes.centered}>
            <Subtitle1>{t('join.notFound.title')}</Subtitle1>
            <Body1 className={classes.muted}>{t('join.notFound.body')}</Body1>
            {me && (
              <Button
                appearance="primary"
                onClick={() => navigate({ to: '/' })}
              >
                {t('join.notFound.back')}
              </Button>
            )}
          </div>
        )}

        {room && (
          <div className={classes.stage}>
            <div className={classes.hero}>
              <Title1
                as="h1"
                className={classes.heroTitle}
              >
                {room.name}
              </Title1>
              {nextGame && (
                <Body1 className={classes.chip}>
                  <CalendarLtr16Regular aria-hidden />
                  {t('join.nextSession', {
                    date: isMobile ? nextGame.shortLabel : nextGame.longLabel,
                    relative: formatDaysAway(nextGame.daysAway, i18n.resolvedLanguage),
                  })}
                </Body1>
              )}
              {room.description && (
                <>
                  <p
                    className={mergeClasses(
                      classes.heroDescription,
                      longDescription && !descriptionExpanded && classes.clamped,
                    )}
                  >
                    {room.description}
                  </p>
                  {longDescription && (
                    <Button
                      appearance="transparent"
                      onClick={() => setDescriptionExpanded((expanded) => !expanded)}
                    >
                      {t(descriptionExpanded ? 'join.showLess' : 'join.showMore')}
                    </Button>
                  )}
                </>
              )}
            </div>

            {playingNow.length > 0 && (
              <div
                className={classes.playingNow}
                role="group"
                aria-label={t('join.playingNow', { count: playingNow.length })}
              >
                <AvatarGroup
                  layout="stack"
                  size={28}
                >
                  {playingInline.map((user) => (
                    <AvatarGroupItem
                      key={user.id}
                      {...userAvatarProps(user)}
                    />
                  ))}
                </AvatarGroup>
                <span
                  className={classes.playingDot}
                  aria-hidden
                />
                <Body1>{t('join.playingNow', { count: playingNow.length })}</Body1>
              </div>
            )}

            <section
              className={classes.picker}
              aria-label={t('join.whoAreYou')}
            >
              <Subtitle1
                as="h2"
                className={classes.pickerTitle}
              >
                {t('join.whoAreYou')}
              </Subtitle1>

              {showSearch && !(isMobile && pendingUser) && (
                <SearchBox
                  className={isMobile ? classes.floatingSearch : classes.search}
                  appearance="filled-darker"
                  placeholder={t('join.search')}
                  aria-label={t('join.search')}
                  value={query}
                  onChange={(_event, data) => setQuery(data.value)}
                />
              )}

              {users.length === 0 && <Body1 className={classes.muted}>{t('join.noPlayers')}</Body1>}
              {users.length > 0 && pickable.length === 0 && (
                <Body1 className={classes.muted}>
                  {normalizedQuery
                    ? t('join.noMatches', { query: query.trim() })
                    : t('join.allTaken')}
                </Body1>
              )}

              {gamemasters.length > 0 && (
                <>
                  <Caption1Strong
                    as="h3"
                    className={classes.groupTitle}
                  >
                    {t('join.gamemasters')}
                  </Caption1Strong>
                  <div className={classes.seats}>{renderSeats(gamemasters)}</div>
                  {pendingUser &&
                    isRoomAdmin(pendingUser.permission) &&
                    passwordPrompt(pendingUser)}
                </>
              )}

              {players.length > 0 && (
                <>
                  <Caption1Strong
                    as="h3"
                    className={classes.groupTitle}
                  >
                    {t('join.players', { count: players.length })}
                  </Caption1Strong>
                  <div className={classes.seats}>
                    {renderSeats(visiblePlayers)}
                    {capPlayers && (
                      <button
                        type="button"
                        className={classes.seat}
                        aria-label={t('join.morePlayers', { count: hiddenPlayers.length })}
                        onClick={() => setShowAllPlayers(true)}
                      >
                        <span className={classes.moreAvatar}>+{hiddenPlayers.length}</span>
                        <span className={classes.seatName}>{t('join.showAll')}</span>
                        <Caption1Strong
                          className={mergeClasses(classes.seatCaption, classes.truncate)}
                        >
                          {hiddenPlayers
                            .slice(0, 2)
                            .map((user) => user.name)
                            .join(', ')}
                          {hiddenPlayers.length > 2 && ', …'}
                        </Caption1Strong>
                      </button>
                    )}
                  </div>
                  {pendingUser &&
                    !isRoomAdmin(pendingUser.permission) &&
                    passwordPrompt(pendingUser)}
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </FluentProvider>
  );
}
