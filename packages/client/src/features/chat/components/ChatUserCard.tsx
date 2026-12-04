import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { userAvatarProps, userCssColor } from '@client/utils/userAppearance';
import { displayName, otherNames, RolePermission } from '@fumblevtt/shared';
import {
  Avatar,
  Button,
  Caption1,
  Input,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Text,
  tokens,
} from '@fluentui/react-components';
import { PersonNoteRegular, SendRegular } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSendMessage } from '../api/chat';

const useStyles = makeStyles({
  surface: { width: '280px', padding: 0, overflow: 'hidden' },
  banner: { height: '56px' },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: `0 ${tokens.spacingHorizontalL} ${tokens.spacingVerticalL}`,
  },
  avatar: {
    marginTop: '-32px',
    borderRadius: tokens.borderRadiusCircular,
    boxShadow: `0 0 0 4px ${tokens.colorNeutralBackground1}`,
    alignSelf: 'flex-start',
  },
  who: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  name: { overflowWrap: 'anywhere' },
  muted: { color: tokens.colorNeutralForeground3 },
  whisper: { width: '100%' },
});

/**
 * Who sent a message, from a click on their name: their card, and a quick whisper to them. The
 * character they wrote as, if any, opens from here too.
 */
export function ChatUserCard({
  user,
  character,
  children,
}: {
  user: PlayerDTO;
  character?: { name: string; open: () => void };
  children: ReactElement;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const canChat = useCan(roomId)(RolePermission.Chat);
  const send = useSendMessage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const name = displayName(user);
  const isMe = user.id === me?.id;

  const whisper = () => {
    const message = text.trim();
    if (!message || send.isPending) return;
    send.mutate(`/w [${name}] ${message}`, {
      onSuccess: () => {
        setText('');
        setOpen(false);
      },
    });
  };

  return (
    <Popover
      open={open}
      onOpenChange={(_, data) => setOpen(data.open)}
      positioning="after-top"
      withArrow={false}
      trapFocus
    >
      <PopoverTrigger disableButtonEnhancement>{children}</PopoverTrigger>
      <PopoverSurface
        className={classes.surface}
        aria-label={name}
      >
        <div
          className={classes.banner}
          style={{ backgroundColor: userCssColor(user) }}
        />
        <div className={classes.body}>
          <Avatar
            className={classes.avatar}
            {...userAvatarProps(user)}
            size={64}
            badge={{ status: user.isOnline ? 'available' : 'offline' }}
          />
          <div className={classes.who}>
            <Text
              size={500}
              weight="semibold"
              className={classes.name}
            >
              {name}
            </Text>
            {otherNames(user).map((other) => (
              <Caption1
                key={other}
                className={classes.muted}
              >
                {other}
              </Caption1>
            ))}
            <Caption1 className={classes.muted}>
              {t(`roles.${user.permission}`)} ·{' '}
              {user.isOnline ? t('users.status.online') : t('users.status.offline')}
            </Caption1>
          </div>
          {character && (
            <Button
              icon={<PersonNoteRegular />}
              onClick={() => {
                setOpen(false);
                character.open();
              }}
            >
              {t('chat.card.openCharacter', { name: character.name })}
            </Button>
          )}
          {!isMe && canChat && (
            <Input
              className={classes.whisper}
              aria-label={t('chat.card.whisper', { name })}
              placeholder={t('chat.card.whisper', { name })}
              value={text}
              disabled={send.isPending}
              onChange={(_, data) => setText(data.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                whisper();
              }}
              contentAfter={
                <Button
                  appearance="transparent"
                  size="small"
                  icon={<SendRegular />}
                  aria-label={t('chat.send')}
                  disabled={!text.trim() || send.isPending}
                  onClick={whisper}
                />
              }
            />
          )}
          {send.error && <Caption1 className={classes.muted}>{send.error.message}</Caption1>}
        </div>
      </PopoverSurface>
    </Popover>
  );
}
