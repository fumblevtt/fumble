import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { apiError } from '@client/api/response';
import { roomApi, type RoomScope } from '@client/api/room/roomApi';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { showToast } from '@client/components/Toast/toast.service';
import { queryClient } from '@client/lib/queryClient';
import { isNullOrWhitespace, otherNames, Permission } from '@fumblevtt/shared';
import {
  Badge,
  Button,
  Caption1,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  mergeClasses,
  Text,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowUndo20Regular,
  Delete20Regular,
  LockClosed16Regular,
  PersonAdd20Regular,
  Warning16Filled,
} from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useForm, useStore } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserFormRow } from '../types/RoomManagement.types';
import { useRoomManagementStyles } from './RoomManagement.styles';
import { SectionLayout } from './SectionLayout';
import { useSectionSave } from './sections';
import { NOT_A_LOGIN, UserAvatar, UserPasswordField, UserRoleField } from './UserFields';

type UserFormValues = { users: UserFormRow[]; removedIds: string[] };

/** The rows that stay after saving: every user not marked for removal. */
const kept = ({ users, removedIds }: UserFormValues) =>
  users.filter((user) => !user.id || !removedIds.includes(user.id));

/** A gamemaster anyone could join as: no password now, and none typed. */
const isUnprotectedGamemaster = (row: UserFormRow, saved: PlayerDTO | undefined) =>
  row.permission === Permission.Gamemaster &&
  !row.password &&
  (row.password === null || !saved?.isPasswordProtected);

export type UserEditing = {
  canEdit: (user: { id: string; permission: Permission }) => boolean;
  open: (userId: string) => void;
};

export function UsersSection({
  title,
  roomId,
  scope,
  meId,
  isGamemaster,
  editUser,
  selectedKey,
  onSelect,
}: {
  title: string;
  roomId: string;
  scope: RoomScope;
  meId?: string;
  isGamemaster: boolean;
  editUser?: UserEditing;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}) {
  const { t } = useTranslation();
  const classes = useRoomManagementStyles();
  const { data: users } = useRoomUsers(roomId, scope);
  const usersById = useMemo(() => new Map(users?.map((u) => [u.id, u])), [users]);
  const [submitted, setSubmitted] = useState(false);

  const saveUsers = useMutation({
    mutationKey: mutationKeys.room(roomId).users,
    mutationFn: async ({ rows, removed }: { rows: UserFormRow[]; removed: string[] }) => {
      if (!rows.some((u) => u.permission === Permission.Gamemaster)) {
        throw new Error(t('users.error.gamemasterRequired'));
      }

      // Update first, so a Gamemaster promoted in this save exists before the old one is removed.
      const { error } = await roomApi(roomId, scope).users.patch({
        users: rows.map(({ key: _key, ...user }) => user),
      });
      if (error) throw apiError(error, t('users.error.saveFailed'));

      for (const userId of removed) {
        const { error } = await roomApi(roomId, scope).users({ userId }).delete();
        if (error) throw apiError(error, t('users.error.removeFailed'));
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).users }),
    onError: (error) => {
      showToast({ intent: 'error', title: t('users.error.saveToast'), text: error.message });
    },
  });

  const defaultValues = useMemo(
    () => ({
      users:
        users?.map<UserFormRow>((u) => ({
          key: u.id,
          id: u.id,
          name: u.name,
          permission: u.permission,
          password: '',
        })) ?? [],
      removedIds: [] as string[],
    }),
    [users],
  );

  const userForm = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      await saveUsers.mutateAsync({ rows: kept(value), removed: value.removedIds });
    },
    validators: {
      onChange: ({ value }) => {
        if (!kept(value).some((u) => u.permission === Permission.Gamemaster)) {
          return t('users.error.gamemasterRequired');
        }
      },
    },
  });

  const rows = useStore(userForm.store, (state) => state.values.users);
  const removedIds = useStore(userForm.store, (state) => state.values.removedIds);
  const errors = useStore(userForm.store, (state) => state.errors);
  // By value, so a change made and undone leaves nothing to save.
  const dirty = useStore(
    userForm.store,
    (state) => JSON.stringify(state.values) !== JSON.stringify(defaultValues),
  );
  const isRemoved = (row: UserFormRow) => !!row.id && removedIds.includes(row.id);
  const keptRows = rows.filter((row) => !isRemoved(row));
  const onlineCount = keptRows.filter((row) => row.id && usersById.get(row.id)?.isOnline).length;

  const selectedIndex = Math.max(
    0,
    rows.findIndex((row) => row.key === selectedKey),
  );
  const selected = rows[selectedIndex];

  useSectionSave('users', dirty, async () => {
    setSubmitted(true);
    // Only the selected user's fields are shown; an empty name elsewhere is shown here.
    const unnamed = kept(userForm.state.values).find((row) => isNullOrWhitespace(row.name));
    if (unnamed) {
      onSelect(unnamed.key);
      return false;
    }
    try {
      await userForm.handleSubmit();
    } catch {
      return false;
    }
    return userForm.state.isSubmitSuccessful;
  });

  const addUser = () => {
    const key = crypto.randomUUID();
    userForm.pushFieldValue('users', {
      key,
      name: '',
      password: '',
      permission: Permission.Player,
    });
    onSelect(key);
  };

  // Saved users stay listed until the form is saved, so a removal can be undone.
  const removeUser = (index: number) => {
    const row = userForm.getFieldValue(`users[${index}]`);
    if (!row?.id) {
      void userForm.removeFieldValue('users', index);
      onSelect(null);
      return;
    }
    // A cleared name must not block saving a user that is going away.
    const saved = usersById.get(row.id);
    if (saved) userForm.setFieldValue(`users[${index}].name`, saved.name);
    userForm.pushFieldValue('removedIds', row.id);
  };

  const restoreUser = (userId: string) => {
    userForm.setFieldValue('removedIds', (ids) => ids.filter((id) => id !== userId));
  };

  const displayName = (row: UserFormRow) =>
    isNullOrWhitespace(row.name) ? t('users.newUserName') : (row.name ?? '');

  const renderDetail = (row: UserFormRow, i: number) => {
    const saved = row.id ? usersById.get(row.id) : undefined;
    const isMe = !!row.id && row.id === meId;
    const isLocked = !isGamemaster && saved?.permission === Permission.Gamemaster;
    // A room always keeps a gamemaster: the last one can neither go nor step down.
    const isLastGamemaster =
      row.permission === Permission.Gamemaster &&
      keptRows.filter((other) => other.permission === Permission.Gamemaster).length === 1;
    const cannotRemove = isMe || isLocked || isLastGamemaster;
    const status = saved
      ? [
          otherNames(saved).length > 0 && saved.alias,
          saved.isOnline ? t('users.status.online') : t('users.status.offline'),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('users.status.new');

    const header = (action: ReactNode) => (
      <div className={classes.detailHeader}>
        <UserAvatar
          user={saved}
          name={row.name ?? ''}
          size={48}
          onEdit={saved && editUser?.canEdit(saved) ? () => editUser.open(saved.id) : undefined}
        />
        <div className={classes.userItemText}>
          <Text
            weight="semibold"
            size={400}
            className={classes.truncate}
          >
            {displayName(row)}
          </Text>
          <Caption1 className={classes.muted}>
            {isMe ? t('users.status.you', { status }) : status}
          </Caption1>
        </div>
        {action}
      </div>
    );

    if (row.id && isRemoved(row)) {
      const userId = row.id;
      return (
        <div
          className={classes.detail}
          data-scroll-memory="user"
        >
          {header(null)}
          <Text>{t('users.remove.pending')}</Text>
          <div>
            <Button
              icon={<ArrowUndo20Regular />}
              onClick={() => restoreUser(userId)}
            >
              {t('users.remove.undoLabel', { name: row.name })}
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div
        className={classes.detail}
        key={row.key}
        data-scroll-memory="user"
      >
        {header(
          <Tooltip
            content={
              isMe
                ? t('users.remove.self')
                : isLocked
                  ? t('users.remove.locked')
                  : isLastGamemaster
                    ? t('users.remove.lastGamemaster')
                    : t('users.remove.action')
            }
            relationship="description"
          >
            <Button
              appearance="subtle"
              aria-label={t('users.remove.action')}
              className={cannotRemove ? undefined : classes.danger}
              icon={<Delete20Regular />}
              disabledFocusable={cannotRemove}
              onClick={() => removeUser(i)}
            />
          </Tooltip>,
        )}

        {errors.length > 0 && (
          <div className={classes.messages}>
            {errors.map((error, index) => (
              <MessageBar
                layout="multiline"
                intent="error"
                key={index}
              >
                <MessageBarBody>{String(error)}</MessageBarBody>
              </MessageBar>
            ))}
          </div>
        )}

        <userForm.Field
          name={`users[${i}].name`}
          validators={{
            onChange: ({ value }) =>
              isNullOrWhitespace(value) ? t('users.error.nameRequired') : undefined,
          }}
        >
          {(field) => {
            const invalid =
              !field.state.meta.isValid || (submitted && isNullOrWhitespace(field.state.value));
            return (
              <Field
                label={t('users.column.name')}
                required
                validationState={invalid ? 'error' : 'none'}
                validationMessage={invalid ? t('users.error.nameRequired') : undefined}
              >
                <Input
                  className={classes.input}
                  disabled={isLocked}
                  value={field.state.value ?? ''}
                  onChange={(_ev, data) => field.handleChange(data.value)}
                  onBlur={field.handleBlur}
                  placeholder={t('users.namePlaceholder')}
                  {...NOT_A_LOGIN}
                />
              </Field>
            );
          }}
        </userForm.Field>

        <userForm.Field name={`users[${i}].permission`}>
          {(field) => (
            <Field
              label={t('users.column.role')}
              hint={isLastGamemaster && !isLocked ? t('users.role.lastGamemaster') : undefined}
            >
              <UserRoleField
                value={field.state.value}
                isGamemaster={isGamemaster}
                disabled={isLocked}
                keepGamemaster={isLastGamemaster}
                onChange={field.handleChange}
              />
            </Field>
          )}
        </userForm.Field>

        <userForm.Field name={`users[${i}].password`}>
          {(field) => (
            <UserPasswordField
              value={field.state.value}
              user={saved}
              disabled={isLocked}
              onChange={field.handleChange}
            />
          )}
        </userForm.Field>

        {isUnprotectedGamemaster(row, saved) && (
          <MessageBar
            layout="multiline"
            intent="warning"
          >
            <MessageBarBody>
              {t('users.unprotectedGamemasters', { count: 1, names: displayName(row) })}
            </MessageBarBody>
          </MessageBar>
        )}
      </div>
    );
  };

  return (
    <SectionLayout
      title={title}
      subtitle={t('users.summary', { count: keptRows.length, online: onlineCount })}
      flush
      actions={
        <Button
          appearance="primary"
          icon={<PersonAdd20Regular />}
          onClick={addUser}
        >
          {t('users.add')}
        </Button>
      }
    >
      <div
        className={classes.users}
        data-scroll-memory="users"
      >
        <div
          className={classes.userList}
          data-scroll-memory="user-list"
          role="group"
          aria-label={t('users.list')}
        >
          {rows.map((row) => {
            const saved = row.id ? usersById.get(row.id) : undefined;
            const removed = isRemoved(row);
            const hasPassword =
              !!row.password || (row.password !== null && !!saved?.isPasswordProtected);
            return (
              <button
                key={row.key}
                type="button"
                aria-current={row === selected}
                className={mergeClasses(
                  classes.userItem,
                  row === selected && classes.userItemActive,
                )}
                onClick={() => onSelect(row.key)}
              >
                <UserAvatar
                  user={saved}
                  name={row.name ?? ''}
                />
                <span className={classes.userItemText}>
                  <Text
                    weight="semibold"
                    className={removed ? classes.removedName : classes.truncate}
                  >
                    {displayName(row)}
                  </Text>
                  <Caption1 className={mergeClasses(classes.muted, classes.truncate)}>
                    {removed ? t('users.remove.pending') : t(`roles.${row.permission}`)}
                  </Caption1>
                </span>
                {!row.id && (
                  <Badge
                    size="small"
                    appearance="tint"
                    color="success"
                  >
                    {t('users.badge.new')}
                  </Badge>
                )}
                {!removed && isUnprotectedGamemaster(row, saved) ? (
                  <Tooltip
                    content={t('users.gamemasterPasswordWarning')}
                    relationship="label"
                  >
                    <span className={classes.warningIcon}>
                      <Warning16Filled />
                    </span>
                  </Tooltip>
                ) : (
                  !removed &&
                  hasPassword && (
                    <Tooltip
                      content={t('users.password.set')}
                      relationship="label"
                    >
                      <span className={classes.statusIcon}>
                        <LockClosed16Regular />
                      </span>
                    </Tooltip>
                  )
                )}
              </button>
            );
          })}
        </div>
        {selected && renderDetail(selected, selectedIndex)}
      </div>
    </SectionLayout>
  );
}
