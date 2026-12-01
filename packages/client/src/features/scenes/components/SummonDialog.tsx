import { mutationKeys } from '@client/api/mutationKeys';
import { userAvatarProps } from '@client/utils/userAppearance';
import type { DialogContentProps } from '@client/components/Dialog/DialogProvider';
import { displayName } from '@fumblevtt/shared';
import { playerClient } from '@client/api/clients/player';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { showToast } from '@client/components/Toast/toast.service';
import {
  Avatar,
  Button,
  Caption1,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    marginTop: tokens.spacingVerticalS,
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  label: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  all: {
    paddingBottom: tokens.spacingVerticalXS,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
});

export interface SummonDialogProps {
  roomId: string;
  sceneId: string;
  sceneName: string;
}

export function SummonDialog({
  roomId,
  sceneId,
  sceneName,
  onClose,
}: SummonDialogProps & DialogContentProps<void>) {
  const { t } = useTranslation();
  const classes = useStyles();
  const { data: users } = useRoomUsers(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const players = (users ?? [])
    .filter((user) => user.id !== me?.id)
    .toSorted((a, b) => Number(b.isOnline) - Number(a.isOnline) || a.name.localeCompare(b.name));

  const summon = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.summon,
    mutationFn: async (userIds: string[]) => {
      const response = await playerClient
        .rooms({ id: roomId })
        .scenes({ sceneId })
        .summon.post({ userIds });
      if (response.error) throw new Error(t('scenes.summon.errors.failed'));
    },
    onSuccess: (_, userIds) => {
      onClose(undefined);
      showToast({
        intent: 'success',
        title: t('scenes.summon.success', { count: userIds.length, scene: sceneName }),
      });
    },
    onError: (error) =>
      showToast({ intent: 'error', title: t('scenes.summon.errors.title'), text: error.message }),
  });

  const isHere = (user: (typeof players)[number]) =>
    user.isOnline && user.sceneIds.includes(sceneId);
  const selectable = players.filter((user) => !isHere(user));
  const pickedIds = selectable.filter((user) => picked.has(user.id)).map((user) => user.id);
  const allState = pickedIds.length > 0 && (pickedIds.length === selectable.length || 'mixed');

  const toggle = (userId: string, checked: boolean) =>
    setPicked((previous) => {
      const next = new Set(previous);
      if (checked) next.add(userId);
      else next.delete(userId);
      return next;
    });

  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open) onClose(undefined);
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{t('scenes.summon.title', { scene: sceneName })}</DialogTitle>
          <DialogContent>
            {t('scenes.summon.description')}
            <div className={classes.list}>
              {selectable.length > 1 ? (
                <div className={classes.all}>
                  <Checkbox
                    checked={allState}
                    label={t('scenes.summon.selectAll')}
                    onChange={() =>
                      setPicked(new Set(allState === true ? [] : selectable.map((user) => user.id)))
                    }
                  />
                </div>
              ) : null}
              {players.map((user) => (
                <div
                  key={user.id}
                  className={classes.row}
                >
                  <Checkbox
                    checked={picked.has(user.id)}
                    disabled={isHere(user)}
                    onChange={(_, data) => toggle(user.id, data.checked === true)}
                    label={
                      <span className={classes.label}>
                        <Avatar
                          {...userAvatarProps(user)}
                          size={24}
                          badge={{ status: user.isOnline ? 'available' : 'offline' }}
                        />
                        {displayName(user)}
                      </span>
                    }
                  />
                </div>
              ))}
              {players.length === 0 ? <Caption1>{t('scenes.summon.noPlayers')}</Caption1> : null}
            </div>
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary"
              disabled={pickedIds.length === 0 || summon.isPending}
              onClick={() => summon.mutate(pickedIds)}
            >
              {t('scenes.summon.submit')}
            </Button>
            <Button
              appearance="secondary"
              onClick={() => onClose(undefined)}
            >
              {t('common.cancel')}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
