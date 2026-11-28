import { userAvatarProps } from '@client/utils/userAppearance';
import { isNullOrWhitespace, Permission, ROLES } from '@fumblevtt/shared';
import {
  Avatar,
  Button,
  Caption1,
  Dropdown,
  Field,
  Input,
  Option,
  Text,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowUndo16Regular, LockOpen16Regular, Warning16Filled } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useTranslation } from 'react-i18next';
import { useRoomManagementStyles } from './RoomManagement.styles';

export function UserAvatar({
  user,
  name,
  onEdit,
}: {
  user: PlayerDTO | undefined;
  name: string;
  onEdit?: () => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  const avatar = (
    <Avatar
      {...userAvatarProps({ name, color: user?.color, avatarUrl: user?.avatarUrl })}
      name={isNullOrWhitespace(name) ? undefined : name}
      size={32}
      badge={user ? { status: user.isOnline ? 'available' : 'offline' } : undefined}
    />
  );
  if (!onEdit) return avatar;
  return (
    <Tooltip
      content={t('users.settings.edit')}
      relationship="label"
    >
      <button
        type="button"
        className={classes.avatarButton}
        onClick={onEdit}
      >
        {avatar}
      </button>
    </Tooltip>
  );
}

export function UserPasswordField({
  value,
  permission,
  user,
  disabled,
  onChange,
}: {
  value: string | null | undefined;
  permission: Permission | undefined;
  user: PlayerDTO | undefined;
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  const isRemoved = value === null;
  const keepsPassword = !!user?.isPasswordProtected && !isRemoved;
  const warn = permission === Permission.Gamemaster && !value && !keepsPassword;
  return (
    <Field className={classes.cell}>
      <Input
        className={classes.input}
        aria-label={t('users.column.password')}
        disabled={disabled}
        type="password"
        value={value ?? ''}
        onChange={(_, data) => onChange(data.value)}
        placeholder={
          isRemoved
            ? t('users.passwordPlaceholder.removed')
            : keepsPassword
              ? t('users.passwordPlaceholder.unchanged')
              : user
                ? t('users.passwordPlaceholder.notSet')
                : t('users.passwordPlaceholder.optional')
        }
        autoComplete="new-password"
        contentAfter={
          <>
            {warn && (
              <Tooltip
                content={t('users.gamemasterPasswordWarning')}
                relationship="label"
              >
                <span className={classes.warningIcon}>
                  <Warning16Filled />
                </span>
              </Tooltip>
            )}
            {keepsPassword && !value && (
              <Tooltip
                content={t('users.password.remove')}
                relationship="label"
              >
                <Button
                  size="small"
                  appearance="transparent"
                  icon={<LockOpen16Regular />}
                  disabled={disabled}
                  onClick={() => onChange(null)}
                />
              </Tooltip>
            )}
            {isRemoved && (
              <Tooltip
                content={t('users.password.keep')}
                relationship="label"
              >
                <Button
                  size="small"
                  appearance="transparent"
                  icon={<ArrowUndo16Regular />}
                  disabled={disabled}
                  onClick={() => onChange('')}
                />
              </Tooltip>
            )}
          </>
        }
      />
    </Field>
  );
}

export function UserRoleField({
  value,
  isGamemaster,
  disabled,
  onChange,
}: {
  value: Permission;
  isGamemaster: boolean;
  disabled: boolean;
  onChange: (value: Permission) => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  return (
    <Dropdown
      aria-label={t('users.column.role')}
      disabled={disabled}
      className={classes.dropdown}
      listbox={{ className: classes.listbox }}
      value={t(`roles.${value}`)}
      selectedOptions={[value]}
      onOptionSelect={(_, data) => {
        const role = ROLES.find((role) => role === data.optionValue);
        if (role) onChange(role);
      }}
    >
      {ROLES.filter(
        (role) => isGamemaster || role !== Permission.Gamemaster || value === Permission.Gamemaster,
      ).map((role) => (
        <Option
          key={role}
          value={role}
          text={t(`roles.${role}`)}
        >
          <div className={classes.option}>
            <Text weight="semibold">{t(`roles.${role}`)}</Text>
            <Caption1 className={classes.optionDescription}>
              {t(`users.role.${role}.description`)}
            </Caption1>
          </div>
        </Option>
      ))}
    </Dropdown>
  );
}
