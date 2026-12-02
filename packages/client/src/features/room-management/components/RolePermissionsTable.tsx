import { useRolePermissions, useSetRolePermissions } from '@client/api/permissions';
import type { RoomScope } from '@client/api/room/roomApi';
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
  createTableColumn,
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
  useTableFeatures,
  useTableSort,
} from '@fluentui/react-components';
import { useMemo } from 'react';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { COMPACT_QUERY } from './RoomManagement.styles';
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
  stacked: {
    display: 'flex',
    flexDirection: 'column',
  },
  stackedItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalM} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  stackedRoles: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    marginTop: tokens.spacingVerticalXS,
  },
  roleHeader: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '100%',
  },
});

export function RolePermissionsTable({
  roomId,
  scope,
  isGamemaster,
}: {
  roomId: string;
  scope: RoomScope;
  isGamemaster: boolean;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const compact = useMediaQuery(COMPACT_QUERY);
  const { data: permissions = ROLE_PERMISSION_DEFAULTS } = useRolePermissions(roomId, scope);
  const setPermissions = useSetRolePermissions(roomId, scope);
  const label = (permission: RolePermission) => t(PERMISSION_LABELS[permission].label);
  const columns = useMemo(
    () => [
      createTableColumn<RolePermission>({
        columnId: 'permission',
        compare: (a, b) =>
          t(PERMISSION_LABELS[a].label).localeCompare(t(PERMISSION_LABELS[b].label)),
      }),
    ],
    [t],
  );
  const {
    getRows,
    sort: { getSortDirection, toggleColumnSort, sort },
  } = useTableFeatures({ columns, items: [...ROLE_PERMISSIONS] }, [useTableSort({})]);

  const fixedMessage = (role: Permission) =>
    role === Permission.Gamemaster
      ? 'permissions.gamemasterFixed'
      : role === Permission.Assistant && !isGamemaster
        ? 'permissions.assistantFixed'
        : undefined;
  const save = (change: Parameters<typeof setPermissions.mutate>[0]) =>
    setPermissions.mutate(change, {
      onError: (error) =>
        showToast({ intent: 'error', title: t('permissions.changeFailed'), text: error.message }),
    });
  const withReason = (role: Permission, control: React.ReactElement) => {
    const message = fixedMessage(role);
    return message ? (
      <Tooltip
        content={t(message)}
        relationship="description"
      >
        <span>{control}</span>
      </Tooltip>
    ) : (
      control
    );
  };

  const roleCheckbox = (permission: RolePermission, role: Permission, labelled: boolean) =>
    withReason(
      role,
      <Checkbox
        label={labelled ? t(`roles.${role}`) : undefined}
        aria-label={t('permissions.table.checkbox', {
          permission: label(permission),
          role: t(`roles.${role}`),
        })}
        checked={permissions[role][permission]}
        disabled={fixedMessage(role) !== undefined}
        onChange={(_, data) => save({ [role]: { [permission]: data.checked === true } })}
      />,
    );

  if (compact) {
    return (
      <div
        className={classes.stacked}
        role="list"
        aria-label={t('permissions.table.label')}
      >
        {ROLE_PERMISSIONS.map((permission) => (
          <div
            key={permission}
            role="listitem"
            className={classes.stackedItem}
          >
            <Text weight="semibold">{label(permission)}</Text>
            <Caption1 className={classes.description}>
              {t(PERMISSION_LABELS[permission].description)}
            </Caption1>
            <div className={classes.stackedRoles}>
              {ROLES.map((role) => (
                <span key={role}>{roleCheckbox(permission, role, true)}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <Table
      className={classes.table}
      size="small"
      sortable
      aria-label={t('permissions.table.label')}
    >
      <TableHeader>
        <TableRow>
          <TableHeaderCell
            sortDirection={getSortDirection('permission')}
            onClick={(event) => toggleColumnSort(event, 'permission')}
          >
            {t('permissions.table.permission')}
          </TableHeaderCell>
          {ROLES.map((role) => {
            const granted = ROLE_PERMISSIONS.filter((permission) => permissions[role][permission]);
            return (
              <TableHeaderCell
                key={role}
                className={classes.role}
              >
                <div className={classes.roleHeader}>
                  {t(`roles.${role}`)}
                  {withReason(
                    role,
                    <Checkbox
                      aria-label={t('permissions.table.all', { role: t(`roles.${role}`) })}
                      checked={
                        granted.length === ROLE_PERMISSIONS.length
                          ? true
                          : granted.length > 0
                            ? 'mixed'
                            : false
                      }
                      disabled={fixedMessage(role) !== undefined}
                      onChange={() => {
                        const grant = granted.length < ROLE_PERMISSIONS.length;
                        save({
                          [role]: Object.fromEntries(
                            ROLE_PERMISSIONS.map((permission) => [permission, grant]),
                          ),
                        });
                      }}
                    />,
                  )}
                </div>
              </TableHeaderCell>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sort(getRows()).map(({ item: permission }) => (
          <TableRow key={permission}>
            <TableCell>
              <div className={classes.permission}>
                <Text weight="semibold">{label(permission)}</Text>
                <Caption1 className={classes.description}>
                  {t(PERMISSION_LABELS[permission].description)}
                </Caption1>
              </div>
            </TableCell>
            {ROLES.map((role) => {
              return (
                <TableCell
                  key={role}
                  className={classes.cell}
                >
                  {roleCheckbox(permission, role, false)}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
