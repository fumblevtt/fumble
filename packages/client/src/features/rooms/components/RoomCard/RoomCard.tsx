import { mutationKeys } from '@client/api/mutationKeys';
import { accountClient } from '@client/api/clients/account';
import { invalidateRoomLists } from '@client/features/rooms/api/rooms';
import { Calendar } from '@fluentui/react-calendar-compat';
import {
  Button,
  Caption1,
  Card,
  CardHeader,
  CardPreview,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Image,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Text,
} from '@fluentui/react-components';
import {
  ArrowSync20Regular,
  Calendar20Regular,
  Delete20Regular,
  Edit20Regular,
  ImageShadowRegular,
  Link20Regular,
  MoreHorizontal20Regular,
} from '@fluentui/react-icons';
import type { Transaction } from '@tanstack/db';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { RoomListItemDTO } from '@server/modules/room/model';
import { useTranslation } from 'react-i18next';
import { showToast } from '@client/components/Toast/toast.service';
import { RoomManagementDialog } from '@client/features/room-management/components/RoomManagement';
import { useRoomCardStyles } from './RoomCard.styles';
import { useCalendarProps } from './useCalendarProps';
import { getRoomImageSrc } from '@client/utils/roomImage';
import { getNextGameInfo } from './RoomCard.utils';

const PREVIEW_HEIGHT = '200px';

export interface RoomCardProps {
  room: RoomListItemDTO;
  onDelete: (roomId: string) => Transaction;
  creatorName?: string | null;
}

export function RoomCard({ room, onDelete, creatorName }: RoomCardProps) {
  const { t, i18n } = useTranslation();
  const calendarProps = useCalendarProps();
  const classes = useRoomCardStyles();
  const router = useRouter();

  const nextGame = getNextGameInfo(room.nextGameAt, i18n.resolvedLanguage);

  const [nextGameDialogOpen, setNextGameDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [minDate, setMinDate] = useState<Date>();
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const setNextGame = useMutation({
    mutationKey: mutationKeys.account.rooms.nextGame,
    mutationFn: async (date: Date) => {
      const { error } = await accountClient.account.rooms({ id: room.id }).patch({
        name: room.name,
        nextGameAt: date,
      });
      if (error) throw new Error(t('roomCard.scheduleFailed'));
    },
    onSuccess: invalidateRoomLists,
    onError: (error) => showToast({ intent: 'error', title: error.message }),
  });

  const copyInviteLink = async (reset: boolean) => {
    try {
      const invite = accountClient.account.rooms({ id: room.id }).invite;
      const { data, error } = reset ? await invite.post() : await invite.get();
      if (error) throw error;
      await navigator.clipboard.writeText(`${window.location.origin}${data}`);
      const title = reset ? 'roomCard.inviteReset' : 'roomCard.inviteCopied';
      showToast({ title: t(title, { name: room.name }) });
    } catch {
      showToast({ intent: 'error', title: t('invite.copyFailed') });
    }
  };

  const openRoom = () => router.navigate({ to: `/room/$id/join`, params: { id: room.id } });

  return (
    <>
      <Card
        className={classes.card}
        focusMode="tab-only"
        aria-label={t('roomCard.open', { name: room.name })}
        onMouseEnter={() => router.preloadRoute({ to: `/room/$id/join`, params: { id: room.id } })}
        onClick={openRoom}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            void openRoom();
          }
        }}
      >
        <CardPreview>
          {room.image ? (
            <Image
              src={getRoomImageSrc(room.image)}
              alt=""
              fit="cover"
              block
              // CardPreview forces `height: 100%` on its child, so the size must be inline.
              style={{ height: PREVIEW_HEIGHT }}
            />
          ) : (
            <div
              className={classes.placeholder}
              aria-hidden
              // CardPreview forces `display: block` on its child, so layout must be inline.
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: PREVIEW_HEIGHT,
              }}
            >
              <ImageShadowRegular />
            </div>
          )}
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
              <Caption1 className={classes.caption}>
                {[
                  creatorName && t('roomCard.createdBy', { name: creatorName }),
                  nextGame && t('roomCard.nextGame', { date: nextGame.longLabel }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Caption1>
            ) : undefined
          }
          action={
            room.canManage ? (
              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    appearance="subtle"
                    icon={<MoreHorizontal20Regular />}
                    aria-label={t('roomCard.moreOptions', { name: room.name })}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </MenuTrigger>

                <MenuPopover onClick={(e) => e.stopPropagation()}>
                  <MenuList>
                    <MenuItem
                      icon={<Link20Regular />}
                      onClick={() => copyInviteLink(false)}
                    >
                      {t('roomCard.copyInviteLink')}
                    </MenuItem>
                    <MenuItem
                      icon={<ArrowSync20Regular />}
                      onClick={() => copyInviteLink(true)}
                    >
                      {t('roomCard.resetInviteLink')}
                    </MenuItem>
                    <MenuItem
                      icon={<Calendar20Regular />}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const today = new Date();
                        setSelectedDate(nextGame?.date ?? today);
                        setMinDate(today);
                        setNextGameDialogOpen(true);
                      }}
                    >
                      {t('roomCard.scheduleNextGame')}
                    </MenuItem>

                    <MenuDivider />

                    <MenuItem
                      icon={<Edit20Regular />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditDialogOpen(true);
                      }}
                    >
                      {t('roomCard.edit')}
                    </MenuItem>

                    <MenuItem
                      className={classes.dangerItem}
                      icon={<Delete20Regular />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteDialogOpen(true);
                      }}
                    >
                      {t('roomCard.delete')}
                    </MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            ) : undefined
          }
        />

        {room.description && <p className={classes.description}>{room.description}</p>}
      </Card>

      <Dialog
        modalType="non-modal"
        open={editDialogOpen}
        onOpenChange={(_event, data) => setEditDialogOpen(data.open)}
      >
        <RoomManagementDialog
          room={room}
          scope="account"
          isGamemaster
          isRoomAdmin
          onClose={() => setEditDialogOpen(false)}
        />
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(_event, data) => setDeleteDialogOpen(data.open)}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{t('roomCard.deleteDialog.title')}</DialogTitle>
            <DialogContent>{t('roomCard.deleteDialog.body', { name: room.name })}</DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                onClick={() => setDeleteDialogOpen(false)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                appearance="primary"
                onClick={() => {
                  setDeleteDialogOpen(false);
                  onDelete(room.id)
                    .when('settled')
                    .catch((error: unknown) =>
                      showToast({
                        intent: 'error',
                        title: t('roomCard.deleteFailed'),
                        text: error instanceof Error ? error.message : undefined,
                      }),
                    );
                }}
              >
                {t('common.delete')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        modalType="non-modal"
        open={nextGameDialogOpen}
        onOpenChange={(_event, data) => setNextGameDialogOpen(data.open)}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{t('roomCard.scheduleNextGame')}</DialogTitle>
            <DialogContent>
              <Calendar
                {...calendarProps}
                minDate={minDate}
                value={selectedDate}
                onSelectDate={(date) => setSelectedDate(date)}
              />
            </DialogContent>

            <DialogActions>
              <Button
                appearance="secondary"
                onClick={() => setNextGameDialogOpen(false)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                appearance="primary"
                disabled={!selectedDate}
                onClick={() => {
                  if (!selectedDate) return;
                  setNextGameDialogOpen(false);
                  setNextGame.mutate(selectedDate);
                }}
              >
                {t('common.save')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
