import { useCan } from '@client/api/permissions';
import { usePlayerLogout } from '@client/api/player/useLogout';
import { useRoomId } from '@client/components/Room/RoomContext';
import { AudioPlayerButton } from '@client/features/audio/components/AudioPlayer';
import { DrawerPanelSidebar } from '@client/features/board/components/SideDrawer';
import { useSidebarPanels } from '../hooks/useSidebarPanels';
import { RAIL_WIDTH, useRailButtonStyles } from './RailButton.styles';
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
  PeopleSettingsFilled,
  PeopleSettingsRegular,
  SettingsFilled,
  SettingsRegular,
  SignOutRegular,
} from '@fluentui/react-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  // Flat on the app's background; the content card beside it carries the depth.
  sidebar: {
    background: tokens.colorNeutralBackground2,
    width: `${RAIL_WIDTH}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
  },
  // Scrolls in a short window rather than squeezing the buttons; the room controls stay below.
  groups: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    // The rail's full width, so the active marker on its edge is not clipped by the scrolling.
    alignSelf: 'stretch',
    minHeight: 0,
    overflowY: 'auto',
    scrollbarWidth: 'none',
  },
  divider: {
    flexGrow: 0,
    alignSelf: 'center',
    width: '40px',
    paddingTop: '8px',
    paddingBottom: '8px',
  },
  icons: { display: 'flex', flexDirection: 'column' },
});

export function BoardSidebar() {
  const classes = useStyles();
  const railButton = useRailButtonStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const [menuOpen, setMenuOpen] = useState(false);
  const can = useCan(roomId);
  const logout = usePlayerLogout(roomId);
  const hasRightPanels = useSidebarPanels('right').length > 0;

  return (
    <div className={classes.sidebar}>
      <div className={classes.groups}>
        <DrawerPanelSidebar side="left" />
        {hasRightPanels && <Divider className={classes.divider} />}
        <DrawerPanelSidebar side="right" />
      </div>
      <div className={classes.icons}>
        <Divider className={classes.divider} />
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
                  className={railButton.button}
                  icon={open ? <PeopleSettingsFilled /> : <PeopleSettingsRegular />}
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
        <AudioPlayerButton className={railButton.button} />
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
              className={railButton.button}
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
            className={railButton.button}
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
