import { useRolePermissions, useSetRolePermissions } from '@client/api/permissions';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import {
  ROLE_PERMISSION_DEFAULTS,
  ROLE_PERMISSIONS,
  ROLES,
  RolePermission,
  Permission,
} from '@fumblevtt/shared';
import {
  Caption1,
  Checkbox,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const PERMISSION_LABELS: Record<RolePermission, { label: string; description: string }> = {
  [RolePermission.ShowPointer]: {
    label: 'permissions.showPointer.label',
    description: 'permissions.showPointer.description',
  },
  [RolePermission.Ping]: {
    label: 'permissions.ping.label',
    description: 'permissions.ping.description',
  },
  [RolePermission.Draw]: {
    label: 'permissions.draw.label',
    description: 'permissions.draw.description',
  },
  [RolePermission.ManageSettings]: {
    label: 'permissions.manageSettings.label',
    description: 'permissions.manageSettings.description',
  },
  [RolePermission.NavigateScenes]: {
    label: 'permissions.navigateScenes.label',
    description: 'permissions.navigateScenes.description',
  },
  [RolePermission.ManageUsers]: {
    label: 'permissions.manageUsers.label',
    description: 'permissions.manageUsers.description',
  },
  [RolePermission.CreateCharacters]: {
    label: 'permissions.createCharacters.label',
    description: 'permissions.createCharacters.description',
  },
  [RolePermission.Chat]: {
    label: 'permissions.chat.label',
    description: 'permissions.chat.description',
  },
  [RolePermission.RollDice]: {
    label: 'permissions.rollDice.label',
    description: 'permissions.rollDice.description',
  },
};

const useStyles = makeStyles({
  table: {
    tableLayout: 'auto',
  },
  permission: {
    display: 'flex',
    flexDirection: 'column',
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
  },
  description: {
    color: tokens.colorNeutralForeground3,
  },
  role: {
    width: '96px',
    textAlign: 'center',
  },
  cell: {
    textAlign: 'center',
  },
});

export function RolePermissionsTable({ isGamemaster }: { isGamemaster: boolean }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: permissions = ROLE_PERMISSION_DEFAULTS } = useRolePermissions(roomId);
  const setPermissions = useSetRolePermissions(roomId);

  return (
    <Table
      className={classes.table}
      size="small"
      aria-label={t('permissions.table.label')}
    >
      <TableHeader>
        <TableRow>
          <TableHeaderCell>{t('permissions.table.permission')}</TableHeaderCell>
          {ROLES.map((role) => (
            <TableHeaderCell
              key={role}
              className={classes.role}
            >
              {t(`roles.${role}`)}
            </TableHeaderCell>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {ROLE_PERMISSIONS.map((permission) => (
          <TableRow key={permission}>
            <TableCell>
              <div className={classes.permission}>
                <Text weight="semibold">{t(PERMISSION_LABELS[permission].label)}</Text>
                <Caption1 className={classes.description}>
                  {t(PERMISSION_LABELS[permission].description)}
                </Caption1>
              </div>
            </TableCell>
            {ROLES.map((role) => {
              const label = t('permissions.table.checkbox', {
                permission: t(PERMISSION_LABELS[permission].label),
                role: t(`roles.${role}`),
              });
              const fixedMessage =
                role === Permission.Gamemaster
                  ? 'permissions.gamemasterFixed'
                  : role === Permission.Assistant && !isGamemaster
                    ? 'permissions.assistantFixed'
                    : undefined;
              const checkbox = (
                <Checkbox
                  aria-label={label}
                  checked={permissions[role][permission]}
                  disabled={fixedMessage !== undefined}
                  onChange={(_, data) =>
                    setPermissions.mutate(
                      { [role]: { [permission]: data.checked === true } },
                      {
                        onError: (error) =>
                          showToast({
                            intent: 'error',
                            title: t('permissions.changeFailed'),
                            text: error.message,
                          }),
                      },
                    )
                  }
                />
              );
              return (
                <TableCell
                  key={role}
                  className={classes.cell}
                >
                  {fixedMessage ? (
                    <Tooltip
                      content={t(fixedMessage)}
                      relationship="description"
                    >
                      <span>{checkbox}</span>
                    </Tooltip>
                  ) : (
                    checkbox
                  )}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
