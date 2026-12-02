import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { RoomUserMenu } from '@client/features/user-settings/components/RoomUserMenu';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { userAvatarProps } from '@client/utils/userAppearance';
import { fullName } from '@fumblevtt/shared';
import { Avatar, Tooltip } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

export function RenderTopRightUI({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const { data: players } = useRoomUsers(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const userSettings = useUserSettings();
  const online = (players ?? []).filter((player) => player.id !== me?.id && player.isOnline);

  return (
    <ul
      className="m-0 box-border flex h-9 list-none flex-row-reverse items-center gap-1 px-1 py-0"
      aria-label={t('board.onlinePlayers')}
    >
      {[...(me ? [me] : []), ...online].map((player) => {
        const name = fullName(player);
        const avatar = (
          <Avatar
            {...userAvatarProps(player)}
            size={32}
          />
        );
        return (
          <li
            key={player.id}
            className="flex"
          >
            {player.id === me?.id ? (
              <RoomUserMenu positioning="below-end">
                <Tooltip
                  content={name}
                  relationship="label"
                >
                  <button
                    type="button"
                    className="flex cursor-pointer rounded-full border-0 bg-transparent p-0"
                  >
                    {avatar}
                  </button>
                </Tooltip>
              </RoomUserMenu>
            ) : userSettings.canEdit(player) ? (
              <Tooltip
                content={name}
                relationship="label"
              >
                <button
                  type="button"
                  className="flex cursor-pointer rounded-full border-0 bg-transparent p-0"
                  onClick={() => userSettings.open(player.id)}
                >
                  {avatar}
                </button>
              </Tooltip>
            ) : (
              <Tooltip
                content={name}
                relationship="label"
              >
                {avatar}
              </Tooltip>
            )}
          </li>
        );
      })}
    </ul>
  );
}
