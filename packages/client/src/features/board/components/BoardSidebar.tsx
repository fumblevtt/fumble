import { useCan } from '@client/api/permissions';
import { usePlayerLogout } from '@client/api/player/useLogout';
import { useRoomId } from '@client/components/Room/RoomContext';
import { AudioOutputButton } from '@client/features/audio/components/AudioOutputButton';
import { DrawerPanelSidebar } from '@client/features/board/components/SideDrawer';
import { RoomManagement } from '@client/features/room-management/components/RoomManagement';
import { RoomUserMenu } from '@client/features/user-settings/components/RoomUserMenu';
import { RolePermission } from '@fumblevtt/shared';
import {
  Button,
  Divider,
  makeStyles,
  ToggleButton,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  AppsSettingsFilled,
  AppsSettingsRegular,
  SettingsFilled,
  SettingsRegular,
  SignOutRegular,
} from '@fluentui/react-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  sidebar: {
    background: tokens.colorNeutralBackground3,
    width: '40px',
    // The border goes outside, so the buttons' hover does not cover it.
    boxSizing: 'content-box',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  icons: { display: 'flex', flexDirection: 'column' },
});

export function BoardSidebar() {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const [menuOpen, setMenuOpen] = useState(false);
  const can = useCan(roomId);
  const logout = usePlayerLogout(roomId);

  return (
    <div className={classes.sidebar}>
      <DrawerPanelSidebar side="left" />
      <div className={classes.icons}>
        <div style={{ paddingTop: 8, paddingBottom: 8 }}>
          <Divider />
        </div>
        {can(RolePermission.ManageUsers) && (
          <RoomManagement>
            {({ open, setOpen }) => (
              <Tooltip
                withArrow
                content={t('roomManagement.title')}
                relationship="label"
                positioning="after"
              >
                <ToggleButton
                  icon={open ? <AppsSettingsFilled /> : <AppsSettingsRegular />}
                  appearance="subtle"
                  shape="square"
                  checked={open}
                  size="large"
                  onClick={() => setOpen(!open)}
                />
              </Tooltip>
            )}
          </RoomManagement>
        )}
        <AudioOutputButton />
        <RoomUserMenu
          positioning="after-bottom"
          onOpenChange={setMenuOpen}
        >
          <Tooltip
            withArrow
            content={t('settings.open')}
            relationship="label"
            positioning="after"
          >
            <ToggleButton
              icon={menuOpen ? <SettingsFilled /> : <SettingsRegular />}
              checked={menuOpen}
              appearance="subtle"
              shape="square"
              size="large"
            />
          </Tooltip>
        </RoomUserMenu>
        <Tooltip
          withArrow
          content={t('board.sidebar.leaveRoom')}
          relationship="label"
          positioning="after"
        >
          <Button
            icon={<SignOutRegular />}
            appearance="subtle"
            shape="square"
            size="large"
            onClick={() => logout.mutate()}
          />
        </Tooltip>
      </div>
    </div>
  );
}
