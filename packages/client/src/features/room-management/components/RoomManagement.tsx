import { usePlayerProfile } from '@client/api/player/useProfile';
import type { RoomScope } from '@client/api/room/roomApi';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomId } from '@client/components/Room/RoomContext';
import { ModulesTab } from '@client/features/modules/components/ModulesTab';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { Permission } from '@fumblevtt/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Tab,
  TabList,
} from '@fluentui/react-components';
import {
  Dismiss24Regular,
  PeopleRegular,
  PuzzlePieceRegular,
  SettingsRegular,
  ShieldKeyholeRegular,
} from '@fluentui/react-icons';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoomManagementProps } from '../types/RoomManagement.types';
import { RolePermissionsTable } from './RolePermissionsTable';
import { RoomForm } from './RoomForm';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { COMPACT_QUERY, useRoomManagementStyles } from './RoomManagement.styles';
import { type UserEditing, UsersTab } from './UsersTab';

const TABS = ['general', 'users', 'permissions', 'modules'] as const;
type RoomManagementTab = (typeof TABS)[number];

export type RoomManagementDialogProps = {
  room: { id: string; name: string; description?: string | null; image?: string | null };
  scope: RoomScope;
  meId?: string;
  isGamemaster: boolean;
  isRoomAdmin: boolean;
  editUser?: UserEditing;
  onClose: () => void;
};

/** The same dialog in the room and on the start page; `scope` picks the API it acts through. */
export function RoomManagementDialog({
  room,
  scope,
  meId,
  isGamemaster,
  isRoomAdmin,
  editUser,
  onClose,
}: RoomManagementDialogProps) {
  const { t } = useTranslation();
  const classes = useRoomManagementStyles();
  const compact = useMediaQuery(COMPACT_QUERY);
  // In the room, general settings are left to the start page.
  const hasGeneral = scope === 'account';
  const [tab, setTab] = useState<RoomManagementTab>(hasGeneral ? 'general' : 'users');

  const tabLabel = (value: RoomManagementTab, label: string) =>
    compact && value !== tab ? null : label;

  const tabList = (
    <TabList
      className={classes.tabs}
      size={compact ? 'small' : 'medium'}
      selectedValue={tab}
      onTabSelect={(_, data) => {
        const next = TABS.find((value) => value === data.value);
        if (next) setTab(next);
      }}
    >
      {hasGeneral && (
        <Tab
          value="general"
          icon={<SettingsRegular />}
          aria-label={t('roomCard.form.tabs.general')}
        >
          {tabLabel('general', t('roomCard.form.tabs.general'))}
        </Tab>
      )}
      <Tab
        value="users"
        icon={<PeopleRegular />}
        aria-label={t('users.tabs.users')}
      >
        {tabLabel('users', t('users.tabs.users'))}
      </Tab>
      {isRoomAdmin && (
        <Tab
          value="permissions"
          icon={<ShieldKeyholeRegular />}
          aria-label={t('users.tabs.permissions')}
        >
          {tabLabel('permissions', t('users.tabs.permissions'))}
        </Tab>
      )}
      {isRoomAdmin && (
        <Tab
          value="modules"
          icon={<PuzzlePieceRegular />}
          aria-label={t('users.tabs.modules')}
        >
          {tabLabel('modules', t('users.tabs.modules'))}
        </Tab>
      )}
    </TabList>
  );

  // Every tab stays mounted, so switching keeps unsaved changes.
  const panel = (value: RoomManagementTab, content: ReactNode) => (
    <div className={value === tab ? classes.contents : classes.hidden}>{content}</div>
  );

  return (
    <DialogSurface className={classes.surface}>
      <DialogBody>
        <DialogTitle
          action={
            <DialogTrigger action="close">
              <Button
                appearance="subtle"
                aria-label={t('common.close')}
                icon={<Dismiss24Regular />}
              />
            </DialogTrigger>
          }
        >
          {t('roomManagement.title')}
        </DialogTitle>

        {hasGeneral &&
          panel(
            'general',
            <RoomForm
              room={room}
              tabs={tabList}
              onClose={onClose}
            />,
          )}
        {panel(
          'users',
          <UsersTab
            tabs={tabList}
            roomId={room.id}
            scope={scope}
            meId={meId}
            isGamemaster={isGamemaster}
            editUser={editUser}
            onClose={onClose}
          />,
        )}
        {isRoomAdmin &&
          panel(
            'permissions',
            <>
              <DialogContent>
                {tabList}
                <RolePermissionsTable
                  roomId={room.id}
                  scope={scope}
                  isGamemaster={isGamemaster}
                />
              </DialogContent>
              {/* Permissions are saved as they are changed. */}
              <DialogActions position="end">
                <DialogTrigger
                  disableButtonEnhancement
                  action="close"
                >
                  <Button appearance="secondary">{t('common.close')}</Button>
                </DialogTrigger>
              </DialogActions>
            </>,
          )}
        {isRoomAdmin &&
          panel(
            'modules',
            <ModulesTab
              tabs={tabList}
              roomId={room.id}
              scope={scope}
            />,
          )}
      </DialogBody>
    </DialogSurface>
  );
}

export function RoomManagement(props: RoomManagementProps) {
  const roomId = useRoomId();
  const { data: room } = useRoom(roomId);
  const { data: me } = usePlayerProfile(roomId);
  const userSettings = useUserSettings();
  const [open, setOpen] = useState(false);
  const isGamemaster = me?.permission === Permission.Gamemaster;

  return (
    <div>
      {typeof props.children === 'function' ? props.children({ open, setOpen }) : props.children}

      {room && (
        <Dialog
          modalType="non-modal"
          open={open}
          onOpenChange={(_event, data) => setOpen(data.open)}
        >
          <RoomManagementDialog
            room={room}
            scope="player"
            meId={me?.id}
            isGamemaster={isGamemaster}
            isRoomAdmin={isGamemaster || me?.permission === Permission.Assistant}
            editUser={userSettings}
            onClose={() => setOpen(false)}
          />
        </Dialog>
      )}
    </div>
  );
}
