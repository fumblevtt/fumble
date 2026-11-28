import { useCan } from '@client/api/permissions';
import { usePlayerLogout } from '@client/api/player/useLogout';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomId } from '@client/components/Room/RoomContext';
import { AudioOutputButton } from '@client/features/audio/components/AudioOutputButton';
import { DrawerPanelSidebar } from '@client/features/board/components/SideDrawer';
import { RoomManagement } from '@client/features/room-management/components/RoomManagement';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { useUserSettingsState } from '@client/features/user-settings/stores/userSettings';
import { toggleFullscreen, useIsFullscreen } from '@client/utils/fullscreen';
import { isRoomAdmin, Layers, RolePermission } from '@fumblevtt/shared';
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
  FullScreenMaximizeRegular,
  FullScreenMinimizeRegular,
  SettingsFilled,
  SettingsRegular,
  SignOutRegular,
} from '@fluentui/react-icons';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { LAYERS } from './RenderCustomStats';

const LAYER_SHORTCUTS: Partial<Record<string, Layers>> = {
  '1': Layers.Token,
  '2': Layers.GM,
  '3': Layers.Background,
};

const useStyles = makeStyles({
  sidebar: {
    background: tokens.colorNeutralBackground3,
    width: '40px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  icons: { display: 'flex', flexDirection: 'column' },
});

export function BoardSidebar({
  activeLayer,
  onLayerChange,
}: {
  activeLayer: Layers;
  onLayerChange: (layer: Layers) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: user } = usePlayerProfile(roomId);
  const userSettings = useUserSettings();
  const ownSettingsOpen = useUserSettingsState((state) => !!user && state.userId === user.id);
  const isAdmin = isRoomAdmin(user?.permission);
  const can = useCan(roomId);
  const logout = usePlayerLogout(roomId);
  const isFullscreen = useIsFullscreen();

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      const layer = event.ctrlKey ? LAYER_SHORTCUTS[event.key] : undefined;
      if (!layer) return;
      onLayerChange(layer);
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, [onLayerChange]);

  return (
    <div className={classes.sidebar}>
      <DrawerPanelSidebar side="left" />
      <div className={classes.icons}>
        {isAdmin &&
          LAYERS.map(({ id, label, Icon, ActiveIcon }) => (
            <Tooltip
              key={id}
              withArrow
              content={t(label)}
              relationship="label"
              positioning="after"
            >
              <ToggleButton
                icon={activeLayer === id ? <ActiveIcon /> : <Icon />}
                appearance="subtle"
                shape="square"
                checked={activeLayer === id}
                size="large"
                onClick={() => onLayerChange(id)}
              />
            </Tooltip>
          ))}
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
        <Tooltip
          withArrow
          content={isFullscreen ? t('board.fullscreen.exit') : t('board.fullscreen.enter')}
          relationship="label"
          positioning="after"
        >
          <ToggleButton
            icon={isFullscreen ? <FullScreenMinimizeRegular /> : <FullScreenMaximizeRegular />}
            checked={isFullscreen}
            appearance="subtle"
            shape="square"
            size="large"
            onClick={() => void toggleFullscreen()}
          />
        </Tooltip>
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
