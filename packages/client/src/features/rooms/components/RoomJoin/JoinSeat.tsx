import { userAvatarProps } from '@client/utils/userAppearance';
import { otherNames } from '@fumblevtt/shared';
import { Avatar, Caption1, mergeClasses } from '@fluentui/react-components';
import { LockClosed12Regular } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useTranslation } from 'react-i18next';
import { useRoomJoinStyles } from './RoomJoin.styles';

export interface JoinSeatProps {
  user: PlayerDTO;
  compact: boolean;
  selected: boolean;
  dimmed: boolean;
  onSelect: (user: PlayerDTO) => void;
}

export function JoinSeat({ user, compact, selected, dimmed, onSelect }: JoinSeatProps) {
  const { t } = useTranslation();
  const classes = useRoomJoinStyles();
  const caption = otherNames(user).length > 0 ? user.alias : t(`roles.${user.permission}`);

  return (
    <button
      type="button"
      className={mergeClasses(classes.seat, dimmed && classes.seatDimmed)}
      aria-pressed={selected}
      aria-label={t('userSelect.joinAs', { name: user.name })}
      onClick={() => onSelect(user)}
    >
      <Avatar
        {...userAvatarProps(user)}
        className={mergeClasses(classes.seatAvatar, selected && classes.seatAvatarSelected)}
        size={compact ? 72 : 96}
      />
      <span className={classes.seatName}>
        <span className={classes.truncate}>{user.name}</span>
        {user.isPasswordProtected && (
          <LockClosed12Regular
            className={classes.seatLock}
            aria-label={t('userSelect.passwordProtected')}
          />
        )}
      </span>
      <Caption1 className={mergeClasses(classes.seatCaption, classes.truncate)}>{caption}</Caption1>
    </button>
  );
}
