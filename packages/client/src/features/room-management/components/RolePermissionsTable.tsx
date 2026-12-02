import { useRolePermissions, useSetRolePermissions } from '@client/api/permissions';
import type { RoomScope } from '@client/api/room/roomApi';
import { showToast } from '@client/components/Toast/toast.service';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import {
  Permission,
  ROLE_PERMISSION_DEFAULTS,
  ROLE_PERMISSIONS,
  ROLES,
  RolePermission,
} from '@fumblevtt/shared';
import {
  Button,
  Caption1,
  Caption1Strong,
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
import { ArrowReset20Regular } from '@fluentui/react-icons';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COMPACT_QUERY } from './RoomManagement.styles';
import { SectionLayout } from './SectionLayout';
import { useSectionSave } from './sections';

const PERMISSION_KEYS: Record<RolePermission, string> = {
  [RolePermission.ManageUsers]: 'manageUsers',
  [RolePermission.NavigateScenes]: 'navigateScenes',
  [RolePermission.ManageSettings]: 'manageSettings',
  [RolePermission.Draw]: 'draw',
  [RolePermission.Ping]: 'ping',
  [RolePermission.ShowPointer]: 'showPointer',
  [RolePermission.CreateCharacters]: 'createCharacters',
  [RolePermission.Chat]: 'chat',
  [RolePermission.RollDice]: 'rollDice',
};

const GROUPS: { id: 'room' | 'board' | 'play'; permissions: RolePermission[] }[] = [
  {
    id: 'room',
    permissions: [
      RolePermission.ManageUsers,
      RolePermission.NavigateScenes,
      RolePermission.ManageSettings,
    ],
  },
  {
    id: 'board',
    permissions: [RolePermission.Draw, RolePermission.Ping, RolePermission.ShowPointer],
  },
  {
    id: 'play',
    permissions: [RolePermission.CreateCharacters, RolePermission.Chat, RolePermission.RollDice],
  },
];

/** Gamemasters may always do everything, so they get no column. */
const EDITABLE_ROLES = ROLES.filter((role) => role !== Permission.Gamemaster);

/** The section's top padding, which the sticky rows reach over. */
const PAD = tokens.spacingVerticalXS;
const HEAD_HEIGHT = '56px';

type Draft = Partial<Record<Permission, Partial<Record<RolePermission, boolean>>>>;

const useStyles = makeStyles({
  // Starts over the scroll area's top padding, where its head sticks: nothing moves when
  // scrolling starts.
  table: { tableLayout: 'auto', marginTop: `calc(-1 * ${PAD})` },
  // The roles stay in view while the permissions scroll.
  // Stuck to the scroll area's very top edge, above its padding, so no row shows above it.
  head: {
    position: 'sticky',
    top: `calc(-1 * ${PAD})`,
    zIndex: 2,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  permission: {
    display: 'flex',
    flexDirection: 'column',
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
  },
  description: { color: tokens.colorNeutralForeground3 },
  permissionColumn: { flex: '1 1 auto', minWidth: 0 },
  role: { flex: '0 0 104px', justifyContent: 'center' },
  roleHeader: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '100%',
  },
  cell: { flex: '0 0 104px', justifyContent: 'center' },
  group: {
    color: tokens.colorNeutralForeground2,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  // A band of its own, so the groups read apart from the permissions in them.
  headRow: { height: HEAD_HEIGHT, backgroundColor: tokens.colorNeutralBackground1 },
  // Each group's band stays under the roles while its permissions scroll by.
  groupRow: {
    position: 'sticky',
    top: `calc(${HEAD_HEIGHT} - ${PAD})`,
    zIndex: 1,
    backgroundColor: tokens.colorNeutralBackground3,
    ':hover': { backgroundColor: tokens.colorNeutralBackground3 },
  },
  groupCell: { flex: '1 1 auto', minHeight: '36px' },
  stacked: { display: 'flex', flexDirection: 'column' },
  stackedGroup: {
    position: 'sticky',
    top: `calc(-1 * ${PAD})`,
    zIndex: 1,
    marginTop: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  stackedItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalM} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
  },
  stackedRoles: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalL,
    marginTop: tokens.spacingVerticalXS,
  },
});

export function RolePermissionsTable({
  title,
  roomId,
  scope,
  isGamemaster,
}: {
  title: string;
  roomId: string;
  scope: RoomScope;
  isGamemaster: boolean;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const compact = useMediaQuery(COMPACT_QUERY);
  const { data: saved = ROLE_PERMISSION_DEFAULTS } = useRolePermissions(roomId, scope);
  const setPermissions = useSetRolePermissions(roomId, scope);
  const [draft, setDraft] = useState<Draft>({});

  const allowed = (role: Permission, permission: RolePermission) =>
    draft[role]?.[permission] ?? saved[role][permission];

  /** Keeps only what differs from the saved permissions, so undoing a change leaves no draft. */
  const change = (changes: Draft) =>
    setDraft((current) => {
      const next: Draft = {};
      for (const role of EDITABLE_ROLES) {
        const merged = { ...current[role], ...changes[role] };
        const differing = Object.entries(merged).filter(
          ([permission, value]) => saved[role][permission as RolePermission] !== value,
        );
        if (differing.length) next[role] = Object.fromEntries(differing);
      }
      return next;
    });

  useSectionSave('permissions', Object.keys(draft).length > 0, () =>
    setPermissions.mutateAsync(draft).then(
      () => true,
      (error: unknown) => {
        showToast({
          intent: 'error',
          title: t('permissions.changeFailed'),
          text: error instanceof Error ? error.message : undefined,
        });
        return false;
      },
    ),
  );

  const label = (permission: RolePermission) =>
    t(`permissions.${PERMISSION_KEYS[permission]}.label`);
  const description = (permission: RolePermission) =>
    t(`permissions.${PERMISSION_KEYS[permission]}.description`);
  const locked = (role: Permission) => role === Permission.Assistant && !isGamemaster;
  const editableRoles = EDITABLE_ROLES.filter((role) => !locked(role));

  const resetToDefaults = () =>
    change(
      Object.fromEntries(
        editableRoles.map((role) => [role, { ...ROLE_PERMISSION_DEFAULTS[role] }]),
      ) as Draft,
    );
  const isDefault = editableRoles.every((role) =>
    ROLE_PERMISSIONS.every(
      (permission) => allowed(role, permission) === ROLE_PERMISSION_DEFAULTS[role][permission],
    ),
  );

  const withReason = (role: Permission, control: ReactElement) =>
    locked(role) ? (
      <Tooltip
        content={t('permissions.assistantFixed')}
        relationship="description"
      >
        <span>{control}</span>
      </Tooltip>
    ) : (
      control
    );

  const roleCheckbox = (permission: RolePermission, role: Permission, labelled: boolean) =>
    withReason(
      role,
      <Checkbox
        label={labelled ? t(`roles.${role}`) : undefined}
        aria-label={t('permissions.table.checkbox', {
          permission: label(permission),
          role: t(`roles.${role}`),
        })}
        checked={allowed(role, permission)}
        disabled={locked(role)}
        onChange={(_, data) => change({ [role]: { [permission]: data.checked === true } })}
      />,
    );

  const content = compact ? (
    <div
      className={classes.stacked}
      role="list"
      aria-label={t('permissions.table.label')}
    >
      {GROUPS.map((group) => (
        // Its own box, so its sticky title is pushed away by the next group's.
        <div key={group.id}>
          <Caption1Strong className={classes.stackedGroup}>
            {t(`permissions.group.${group.id}`)}
          </Caption1Strong>
          {group.permissions.map((permission) => (
            <div
              key={permission}
              role="listitem"
              className={classes.stackedItem}
            >
              <Text weight="semibold">{label(permission)}</Text>
              <Caption1 className={classes.description}>{description(permission)}</Caption1>
              <div className={classes.stackedRoles}>
                {EDITABLE_ROLES.map((role) => (
                  <span key={role}>{roleCheckbox(permission, role, true)}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  ) : (
    // Rendered as boxes, not a native table, so each group can be a box of its own: its sticky band
    // is then pushed away by the next group's instead of piling up under the roles.
    <Table
      className={classes.table}
      size="small"
      noNativeElements
      aria-label={t('permissions.table.label')}
    >
      <TableHeader className={classes.head}>
        <TableRow className={classes.headRow}>
          <TableHeaderCell className={classes.permissionColumn}>
            {t('permissions.table.permission')}
          </TableHeaderCell>
          {EDITABLE_ROLES.map((role) => {
            const granted = ROLE_PERMISSIONS.filter((permission) => allowed(role, permission));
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
                      disabled={locked(role)}
                      onChange={() => {
                        const grant = granted.length < ROLE_PERMISSIONS.length;
                        change({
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
      {GROUPS.map((group) => (
        <TableBody key={group.id}>
          <TableRow className={classes.groupRow}>
            <TableCell className={classes.groupCell}>
              <Caption1Strong className={classes.group}>
                {t(`permissions.group.${group.id}`)}
              </Caption1Strong>
            </TableCell>
          </TableRow>
          {group.permissions.map((permission) => (
            <TableRow key={permission}>
              <TableCell className={classes.permissionColumn}>
                <div className={classes.permission}>
                  <Text weight="semibold">{label(permission)}</Text>
                  <Caption1 className={classes.description}>{description(permission)}</Caption1>
                </div>
              </TableCell>
              {EDITABLE_ROLES.map((role) => (
                <TableCell
                  key={role}
                  className={classes.cell}
                >
                  {roleCheckbox(permission, role, false)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      ))}
    </Table>
  );

  return (
    <SectionLayout
      title={title}
      subtitle={t('roomManagement.sections.permissions.subtitle')}
      actions={
        <Button
          icon={<ArrowReset20Regular />}
          disabled={isDefault}
          onClick={resetToDefaults}
        >
          {t('permissions.reset')}
        </Button>
      }
    >
      {content}
    </SectionLayout>
  );
}
