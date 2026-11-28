import { useCan } from '@client/api/permissions';
import { usePlayerLogout } from '@client/api/player/useLogout';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { AudioOutputButton } from '@client/features/audio/components/AudioOutputButton';
import { DrawerPanelSidebar } from '@client/features/board/components/SideDrawer';
import { RoomManagement } from '@client/features/room-management/components/RoomManagement';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { useUserSettingsState } from '@client/features/user-settings/stores/userSettings';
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
  const { data: user } = usePlayerProfile(roomId);
  const userSettings = useUserSettings();
  const ownSettingsOpen = useUserSettingsState((state) => !!user && state.userId === user.id);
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
        {user && userSettings.canEdit(user) && (
          <Tooltip
            withArrow
            content={t('settings.open')}
            relationship="label"
            positioning="after"
          >
            <ToggleButton
              icon={ownSettingsOpen ? <SettingsFilled /> : <SettingsRegular />}
              checked={ownSettingsOpen}
              appearance="subtle"
              shape="square"
              size="large"
              onClick={() => userSettings.open(user.id)}
            />
          </Tooltip>
        )}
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
