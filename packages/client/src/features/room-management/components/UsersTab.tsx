import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { apiError } from '@client/api/response';
import { roomApi, type RoomScope } from '@client/api/room/roomApi';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { showToast } from '@client/components/Toast/toast.service';
import { queryClient } from '@client/lib/queryClient';
import { isNullOrWhitespace, Permission } from '@fumblevtt/shared';
import {
  Badge,
  Button,
  Caption1,
  DialogActions,
  DialogContent,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Text,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowUndo20Regular, Delete20Regular, PersonAdd20Regular } from '@fluentui/react-icons';
import { useForm, useStore } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserFormRow } from '../types/RoomManagement.types';
import { InviteLinkButton } from './InviteLinkButton';
import { useRoomManagementStyles } from './RoomManagement.styles';
import { UserAvatar, UserPasswordField, UserRoleField } from './UserFields';

type UserFormValues = { users: UserFormRow[]; removedIds: string[] };

/** The rows that stay after saving: every user not marked for removal. */
const kept = ({ users, removedIds }: UserFormValues) =>
  users.filter((user) => !user.id || !removedIds.includes(user.id));

export type UserEditing = {
  canEdit: (user: { id: string; permission: Permission }) => boolean;
  open: (userId: string) => void;
};

export function UsersTab({
  tabs,
  roomId,
  scope,
  meId,
  isGamemaster,
  editUser,
  onClose,
}: {
  tabs: ReactNode;
  roomId: string;
  scope: RoomScope;
  meId?: string;
  isGamemaster: boolean;
  editUser?: UserEditing;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const classes = useRoomManagementStyles();
  const { data: users } = useRoomUsers(roomId, scope);
  const usersById = useMemo(() => new Map(users?.map((u) => [u.id, u])), [users]);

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
      onClose();
    },
    validators: {
      onChange: ({ value }) => {
        if (!kept(value).some((u) => u.permission === Permission.Gamemaster)) {
          return t('users.error.gamemasterRequired');
        }
      },
    },
  });

  const errors = useStore(userForm.store, (state) => state.errors);
  // Joined, so the store compares by value, not by array identity.
  const removedIds = useStore(userForm.store, (state) => state.values.removedIds.join('\n'))
    .split('\n')
    .filter(Boolean);
  const rowCount = useStore(userForm.store, (state) => kept(state.values).length);
  const onlineCount = useStore(
    userForm.store,
    (state) => kept(state.values).filter((u) => u.id && usersById.get(u.id)?.isOnline).length,
  );

  // Selected as a joined string so the store compares by value, not by array identity.
  const unprotectedGamemasterNames = useStore(userForm.store, (state) =>
    kept(state.values)
      .filter(
        (u) =>
          u.permission === Permission.Gamemaster &&
          !u.password &&
          (u.password === null || !(u.id && usersById.get(u.id)?.isPasswordProtected)),
      )
      .map((u) => (isNullOrWhitespace(u.name) ? t('users.newUserName') : u.name))
      .join('\n'),
  );
  const unprotectedGamemasters = unprotectedGamemasterNames
    ? unprotectedGamemasterNames.split('\n')
    : [];

  const addUser = () => {
    userForm.pushFieldValue('users', {
      key: crypto.randomUUID(),
      name: '',
      password: '',
      permission: Permission.Player,
    });
  };

  // Saved users stay listed until the form is saved, so a removal can be undone.
  const removeUser = (index: number) => {
    const userId = userForm.getFieldValue(`users[${index}].id`);
    if (!userId) {
      void userForm.removeFieldValue('users', index);
      return;
    }
    // A cleared name must not block saving a user that is going away.
    const saved = usersById.get(userId);
    if (saved) userForm.setFieldValue(`users[${index}].name`, saved.name);
    userForm.pushFieldValue('removedIds', userId);
  };

  const restoreUser = (userId: string) => {
    userForm.setFieldValue('removedIds', (ids) => ids.filter((id) => id !== userId));
  };

  return (
    <form
      className={classes.contents}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        return userForm.handleSubmit();
      }}
    >
      <DialogContent>
        {tabs}

        <div className={classes.intro}>
          {isGamemaster && (
            <InviteLinkButton
              roomId={roomId}
              scope={scope}
            />
          )}
        </div>

        <div
          className={classes.header}
          aria-hidden
        >
          <span />
          <Caption1>{t('users.column.name')}</Caption1>
          <Caption1>{t('users.column.password')}</Caption1>
          <Caption1>{t('users.column.role')}</Caption1>
          <span />
        </div>

        <div className={classes.list}>
          <userForm.Field
            name="users"
            mode="array"
          >
            {(arrayField) =>
              arrayField.state.value.map((row, i) => {
                const saved = row.id ? usersById.get(row.id) : undefined;
                const isMe = !!row.id && row.id === meId;
                const isLocked = !isGamemaster && saved?.permission === Permission.Gamemaster;

                if (row.id && removedIds.includes(row.id)) {
                  const userId = row.id;
                  return (
                    <div
                      key={row.key}
                      className={classes.removedRow}
                    >
                      <span className={classes.removedAvatar}>
                        <UserAvatar
                          user={saved}
                          name={row.name ?? ''}
                        />
                      </span>
                      <span className={classes.removedText}>
                        <Text className={classes.removedName}>{row.name}</Text>
                        <Caption1 className={classes.summary}>{t('users.remove.pending')}</Caption1>
                      </span>
                      <Button
                        appearance="subtle"
                        icon={<ArrowUndo20Regular />}
                        aria-label={t('users.remove.undoLabel', { name: row.name })}
                        onClick={() => restoreUser(userId)}
                      >
                        {t('users.remove.undo')}
                      </Button>
                    </div>
                  );
                }

                return (
                  <div
                    key={row.key}
                    className={classes.row}
                  >
                    <userForm.Subscribe selector={(s) => s.values.users[i]?.name}>
                      {(name) => (
                        <UserAvatar
                          user={saved}
                          name={name ?? ''}
                          onEdit={
                            saved && editUser?.canEdit(saved)
                              ? () => editUser.open(saved.id)
                              : undefined
                          }
                        />
                      )}
                    </userForm.Subscribe>

                    <userForm.Field
                      name={`users[${i}].name`}
                      validators={{
                        onChange: ({ value }) =>
                          isNullOrWhitespace(value) ? t('users.error.nameRequired') : undefined,
                      }}
                    >
                      {(field) => (
                        <Field
                          className={classes.cell}
                          validationState={field.state.meta.isValid ? 'none' : 'error'}
                          validationMessage={field.state.meta.errors.join(', ')}
                          hint={saved?.alias ? t('users.alias', { alias: saved.alias }) : undefined}
                        >
                          <Input
                            className={classes.input}
                            aria-label={t('users.column.name')}
                            disabled={isLocked}
                            value={field.state.value ?? ''}
                            onChange={(_ev, data) => field.handleChange(data.value)}
                            onBlur={field.handleBlur}
                            placeholder={t('users.namePlaceholder')}
                            autoComplete="off"
                            contentAfter={
                              !row.id ? (
                                <Badge
                                  size="small"
                                  appearance="tint"
                                  color="success"
                                >
                                  {t('users.badge.new')}
                                </Badge>
                              ) : undefined
                            }
                          />
                        </Field>
                      )}
                    </userForm.Field>

                    <userForm.Field name={`users[${i}].password`}>
                      {(field) => (
                        <userForm.Subscribe selector={(s) => s.values.users[i]?.permission}>
                          {(permission) => (
                            <UserPasswordField
                              value={field.state.value}
                              permission={permission}
                              user={saved}
                              disabled={isLocked}
                              onChange={field.handleChange}
                            />
                          )}
                        </userForm.Subscribe>
                      )}
                    </userForm.Field>

                    <userForm.Field name={`users[${i}].permission`}>
                      {(field) => (
                        <UserRoleField
                          value={field.state.value}
                          isGamemaster={isGamemaster}
                          disabled={isLocked}
                          onChange={field.handleChange}
                        />
                      )}
                    </userForm.Field>

                    <Tooltip
                      content={
                        isMe
                          ? t('users.remove.self')
                          : isLocked
                            ? t('users.remove.locked')
                            : t('users.remove.label')
                      }
                      relationship="label"
                    >
                      <Button
                        icon={<Delete20Regular />}
                        appearance="subtle"
                        disabledFocusable={isMe || isLocked}
                        onClick={() => removeUser(i)}
                      />
                    </Tooltip>
                  </div>
                );
              })
            }
          </userForm.Field>
        </div>

        <Button
          className={classes.addButton}
          appearance="subtle"
          icon={<PersonAdd20Regular />}
          onClick={addUser}
        >
          {t('users.add')}
        </Button>

        {(errors.length > 0 || unprotectedGamemasters.length > 0) && (
          <div className={classes.messages}>
            {errors.map((error, index) => (
              <MessageBar
                intent="error"
                key={index}
              >
                <MessageBarBody>{String(error)}</MessageBarBody>
              </MessageBar>
            ))}
            {unprotectedGamemasters.length > 0 && (
              <MessageBar intent="warning">
                <MessageBarBody>
                  {t('users.unprotectedGamemasters', {
                    count: unprotectedGamemasters.length,
                    names: new Intl.ListFormat(i18n.resolvedLanguage, {
                      type: 'conjunction',
                    }).format(unprotectedGamemasters),
                  })}
                </MessageBarBody>
              </MessageBar>
            )}
          </div>
        )}
      </DialogContent>

      <DialogActions
        position="start"
        className={classes.footerStart}
      >
        <Caption1 className={classes.summary}>
          {t('users.summary', { count: rowCount, online: onlineCount })}
        </Caption1>
      </DialogActions>
      <DialogActions position="end">
        <DialogTrigger
          disableButtonEnhancement
          action="close"
        >
          <Button appearance="secondary">{t('common.cancel')}</Button>
        </DialogTrigger>
        <userForm.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting, state.isPristine]}
        >
          {([canSubmit, isSubmitting, isPristine]) => (
            <Button
              type="submit"
              appearance="primary"
              disabled={!canSubmit || isSubmitting || isPristine}
            >
              {isSubmitting ? t('users.saving') : t('users.saveChanges')}
            </Button>
          )}
        </userForm.Subscribe>
      </DialogActions>
    </form>
  );
}
