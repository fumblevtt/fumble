import { userAvatarProps } from '@client/utils/userAppearance';
import { isNullOrWhitespace, Permission, ROLES } from '@fumblevtt/shared';
import {
  Avatar,
  Button,
  Caption1,
  Field,
  Input,
  Radio,
  RadioGroup,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowUndo16Regular, LockOpen16Regular } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useTranslation } from 'react-i18next';
import { useRoomManagementStyles } from './RoomManagement.styles';

/**
 * A name next to a password field reads as a sign-up form to browsers and password managers, which
 * then offer to fill it or to make up an email alias. These are a room's seats, not accounts.
 */
export const NOT_A_LOGIN = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-form-type': 'other',
  'data-bwignore': true,
} as const;

export function UserAvatar({
  user,
  name,
  size = 32,
  onEdit,
}: {
  user: PlayerDTO | undefined;
  name: string;
  size?: 32 | 48;
  onEdit?: () => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  const avatar = (
    <Avatar
      {...userAvatarProps({ name, color: user?.color, avatarUrl: user?.avatarUrl })}
      name={isNullOrWhitespace(name) ? undefined : name}
      size={size}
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

/** A new password, or the stored one kept or removed; the hint says which. */
export function UserPasswordField({
  value,
  user,
  disabled,
  onChange,
}: {
  value: string | null | undefined;
  user: PlayerDTO | undefined;
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  const isRemoved = value === null;
  const keepsPassword = !!user?.isPasswordProtected && !isRemoved;
  const status = isRemoved
    ? t('users.password.status.removed')
    : value
      ? t('users.password.status.new')
      : keepsPassword
        ? t('users.password.status.set')
        : t('users.password.status.none');
  return (
    <Field
      label={t('users.column.password')}
      hint={status}
    >
      <Input
        className={classes.input}
        disabled={disabled}
        type="password"
        value={value ?? ''}
        onChange={(_, data) => onChange(data.value)}
        placeholder={
          keepsPassword ? t('users.passwordPlaceholder.change') : t('users.passwordPlaceholder.set')
        }
        {...NOT_A_LOGIN}
        contentAfter={
          <>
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

/** The four roles, each with what it may do; a role list this short reads best all at once. */
export function UserRoleField({
  value,
  isGamemaster,
  disabled,
  keepGamemaster = false,
  onChange,
}: {
  value: Permission;
  isGamemaster: boolean;
  disabled: boolean;
  /** The last gamemaster: the other roles are offered but cannot be picked. */
  keepGamemaster?: boolean;
  onChange: (value: Permission) => void;
}) {
  const classes = useRoomManagementStyles();
  const { t } = useTranslation();
  return (
    <RadioGroup
      value={value}
      disabled={disabled}
      onChange={(_, data) => {
        const role = ROLES.find((role) => role === data.value);
        if (role) onChange(role);
      }}
    >
      {ROLES.filter(
        (role) => isGamemaster || role !== Permission.Gamemaster || value === Permission.Gamemaster,
      ).map((role) => (
        <Radio
          key={role}
          value={role}
          disabled={keepGamemaster && role !== Permission.Gamemaster}
          label={
            <span className={classes.option}>
              {t(`roles.${role}`)}
              <Caption1 className={classes.optionDescription}>
                {t(`users.role.${role}.description`)}
              </Caption1>
            </span>
          }
        />
      ))}
    </RadioGroup>
  );
}
