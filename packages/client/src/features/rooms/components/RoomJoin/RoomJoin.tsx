import { mutationKeys } from '@client/api/mutationKeys';
import { clearPlayerSession } from '@client/api/player/session';
import { playerClient } from '@client/api/clients/player';
import { useAccountProfile } from '@client/api/account/useProfile';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useDialog } from '@client/components/Dialog/DialogProvider';
import { RouterBreadcrumbButton } from '@client/components/router/RouterLink';
import {
  Body1,
  Breadcrumb,
  BreadcrumbButton,
  BreadcrumbDivider,
  BreadcrumbItem,
  Button,
  Divider,
  Spinner,
  Subtitle1,
  Title2,
} from '@fluentui/react-components';
import { CalendarLtr16Regular, ImageShadowRegular } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { getRoomImageSrc } from '@client/utils/roomImage';
import { formatDaysAway, getNextGameInfo } from '../RoomCard/RoomCard.utils';
import { showToast } from '@client/components/Toast/toast.service';
import { UserSelect } from '@client/components/UserSelect';
import { JoinPasswordDialog } from './JoinPasswordDialog';
import { useRoomJoinStyles } from './RoomJoin.styles';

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
  const { openDialog } = useDialog();

  const { data: me } = useAccountProfile();
  const { data: room, isLoading } = useRoom(roomId);
  const { data: users } = useRoomUsers(roomId);

  const joinRoom = useMutation({
    mutationKey: mutationKeys.room(roomId).join,
    mutationFn: async ({ id, password }: { id: string; password?: string }) => {
      const { response } = await playerClient.rooms({ id: roomId }).join.post({ id, password });
      if (!response.ok) throw new Error(t(JOIN_ERRORS[response.status] ?? 'join.error.failed'));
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
      void openDialog(JoinPasswordDialog, {
        userName: user.name,
        onJoin: (password: string) => joinRoom.mutateAsync({ id: user.id, password }),
      });
      return;
    }
    joinRoom.mutate(
      { id: user.id },
      {
        onError: (error) =>
          showToast({ intent: 'error', title: t('join.error.toast'), text: error.message }),
      },
    );
  };

  const nextGame = getNextGameInfo(room?.nextGameAt, i18n.resolvedLanguage);

  return (
    <div className={classes.page}>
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
              <BreadcrumbButton current>{room.name}</BreadcrumbButton>
            </BreadcrumbItem>
          </Breadcrumb>
        )}
      </AppHeader>

      <main className={classes.main}>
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
          <div className={classes.content}>
            <article className={classes.panel}>
              {room.image ? (
                <img
                  className={classes.cover}
                  src={getRoomImageSrc(room.image)}
                  alt=""
                />
              ) : (
                <div
                  className={classes.placeholder}
                  aria-hidden
                >
                  <ImageShadowRegular />
                </div>
              )}

              <div className={classes.body}>
                <div className={classes.intro}>
                  <Title2
                    as="h1"
                    className={classes.title}
                  >
                    {room.name}
                  </Title2>
                  {nextGame && (
                    <Body1 className={classes.nextGame}>
                      <CalendarLtr16Regular />
                      {t('join.nextGame', {
                        date: nextGame.longLabel,
                        relative: formatDaysAway(nextGame.daysAway, i18n.resolvedLanguage),
                      })}
                    </Body1>
                  )}
                  {room.description && <p className={classes.description}>{room.description}</p>}
                </div>

                <Divider />

                {users?.length ? (
                  <div className={classes.players}>
                    {users.map((user) => (
                      <UserSelect
                        key={user.id}
                        user={user}
                        onClick={() => selectUser(user)}
                      />
                    ))}
                  </div>
                ) : (
                  <Body1 className={classes.muted}>{t('join.noPlayers')}</Body1>
                )}
              </div>
            </article>
          </div>
        )}
      </main>
    </div>
  );
}
