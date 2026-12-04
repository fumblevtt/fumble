import { useAccountProfile } from '@client/api/account/useProfile';
import { useCan } from '@client/api/permissions';
import { usePlayerLogout } from '@client/api/player/useLogout';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { AccountDialog } from '@client/components/Account/AccountDialog';
import { PreferenceMenuItems } from '@client/components/Account/PreferenceMenuItems';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useUserSettingsStore } from '@client/features/user-settings/stores/userSettings';
import { userAvatarProps } from '@client/utils/userAppearance';
import { displayName, otherNames, RolePermission } from '@fumblevtt/shared';
import {
  Avatar,
  Body1Strong,
  Caption1,
  makeStyles,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  type PositioningShorthand,
  tokens,
} from '@fluentui/react-components';
import {
  PersonEdit20Regular,
  PersonSettings20Regular,
  SignOut20Regular,
} from '@fluentui/react-icons';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  popover: { minWidth: '280px' },
  identity: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
  },
  identityText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  truncate: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 },
});

export interface RoomUserMenuProps {
  /** A button; it gets the menu's open state through `onOpenChange`. */
  children: ReactElement;
  positioning?: PositioningShorthand;
  onOpenChange?: (open: boolean) => void;
}

/** The lobby's account menu, in a room: your room profile, your preferences and your account. */
export function RoomUserMenu({ children, positioning, onOpenChange }: RoomUserMenuProps) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const { data: account } = useAccountProfile();
  const playedBy = me ? otherNames(me, account?.name).join(' · ') : '';
  const can = useCan(roomId);
  const settings = useUserSettingsStore();
  const logout = usePlayerLogout(roomId);
  const [editingAccount, setEditingAccount] = useState(false);

  return (
    <>
      <Menu
        positioning={positioning}
        onOpenChange={(_, data) => onOpenChange?.(data.open)}
      >
        <MenuTrigger disableButtonEnhancement>{children}</MenuTrigger>
        <MenuPopover className={classes.popover}>
          {me && (
            <div className={classes.identity}>
              <Avatar
                {...userAvatarProps(me)}
                size={40}
              />
              <div className={classes.identityText}>
                <Body1Strong className={classes.truncate}>{displayName(me)}</Body1Strong>
                {playedBy && (
                  <Caption1 className={mergeClasses(classes.truncate, classes.muted)}>
                    {t('settings.profile.playedBy', { name: playedBy })}
                  </Caption1>
                )}
              </div>
            </div>
          )}
          <MenuList>
            {me && can(RolePermission.ManageSettings) && (
              <MenuItem
                icon={<PersonEdit20Regular />}
                onClick={() => settings.getState().open(me.id)}
              >
                {t('settings.roomProfile.edit')}
              </MenuItem>
            )}
            <MenuDivider />
            <PreferenceMenuItems />
            <MenuDivider />
            {account && (
              <MenuItem
                icon={<PersonSettings20Regular />}
                onClick={() => setEditingAccount(true)}
              >
                {t('account.edit')}
              </MenuItem>
            )}
            <MenuItem
              icon={<SignOut20Regular />}
              onClick={() => logout.mutate()}
            >
              {t('board.sidebar.leaveRoom')}
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <AccountDialog
        open={editingAccount}
        onClose={() => setEditingAccount(false)}
      />
    </>
  );
}
