import { mutationKeys } from '@client/api/mutationKeys';
import { playerClient } from '@client/api/clients/player';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { queryKeys } from '@client/api/queryKeys';
import { apiError } from '@client/api/response';
import { useRoomId } from '@client/components/Room/RoomContext';
import { isNullOrWhitespace, Permission } from '@fumblevtt/shared';
import {
  Badge,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Tab,
  TabList,
  Tooltip,
} from '@fluentui/react-components';
import { Delete20Regular, Dismiss24Regular, PersonAdd20Regular } from '@fluentui/react-icons';
import { useForm, useStore } from '@tanstack/react-form';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InviteLinkButton } from './InviteLinkButton';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { RolePermissionsTable } from './RolePermissionsTable';
import { showToast } from '@client/components/Toast/toast.service';
import { useRoomManagementStyles } from './RoomManagement.styles';
import type { RoomManagementProps, UserFormRow } from '../types/RoomManagement.types';
import { ModulesTab } from '@client/features/modules/components/ModulesTab';
import { UserAvatar, UserPasswordField, UserRoleField } from './UserFields';

export function RoomManagement(props: RoomManagementProps) {
  const { t, i18n } = useTranslation();
  const roomId = useRoomId();
  const { data: users } = useRoomUsers(roomId);
  const { data: me } = usePlayerProfile(roomId);

  const classes = useRoomManagementStyles();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'users' | 'permissions' | 'modules'>('users');
  const changeOpen: typeof setOpen = (next) => {
    const value = typeof next === 'function' ? next(open) : next;
    if (value && !open) {
      setTab('users');
      userForm.reset();
    }
    setOpen(value);
  };
  // Only gamemasters manage gamemasters; others with Manage users see their rows, but not change them.
  const isGamemaster = me?.permission === Permission.Gamemaster;
  const isRoomAdmin = isGamemaster || me?.permission === Permission.Assistant;

  const usersById = useMemo(() => new Map(users?.map((u) => [u.id, u])), [users]);
  const userSettings = useUserSettings();

  const saveUsers = useMutation({
    mutationKey: mutationKeys.room(roomId).users,
    mutationFn: async ({ rows, removed }: { rows: UserFormRow[]; removed: string[] }) => {
      if (!rows.some((u) => u.permission === Permission.Gamemaster)) {
        throw new Error(t('users.error.gamemasterRequired'));
      }

      // Update first, so a Gamemaster promoted in this save exists before the old one is removed.
      const { error } = await playerClient.rooms({ id: roomId }).users.patch({
        users: rows.map(({ key: _key, ...user }) => user),
      });
      if (error) throw apiError(error, t('users.error.saveFailed'));

      for (const userId of removed) {
        const { error } = await playerClient.rooms({ id: roomId }).users({ userId }).delete();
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
      await saveUsers.mutateAsync({ rows: value.users, removed: value.removedIds });
      setOpen(false);
    },
    validators: {
      onChange: ({ value }) => {
        if (!value.users.some((u) => u.permission === Permission.Gamemaster)) {
          return t('users.error.gamemasterRequired');
        }
      },
    },
  });

  const errors = useStore(userForm.store, (state) => state.errors);
  const rowCount = useStore(userForm.store, (state) => state.values.users.length);
  const onlineCount = useStore(
    userForm.store,
    (state) => state.values.users.filter((u) => u.id && usersById.get(u.id)?.isOnline).length,
  );

  // Selected as a joined string so the store compares by value, not by array identity.
  const unprotectedGamemasterNames = useStore(userForm.store, (state) =>
    state.values.users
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

  const removeUser = (index: number) => {
    const userId = userForm.getFieldValue(`users[${index}].id`);
    if (userId) userForm.pushFieldValue('removedIds', userId);
    void userForm.removeFieldValue('users', index);
  };

  const tabList = isRoomAdmin && (
    <TabList
      className={classes.tabs}
      selectedValue={tab}
      onTabSelect={(_, data) => {
        if (data.value === 'users' || data.value === 'permissions' || data.value === 'modules')
          setTab(data.value);
      }}
    >
      <Tab value="users">{t('users.tabs.users')}</Tab>
      <Tab value="permissions">{t('users.tabs.permissions')}</Tab>
      <Tab value="modules">{t('users.tabs.modules')}</Tab>
    </TabList>
  );

  return (
    <div>
      {typeof props.children === 'function'
        ? props.children({ open, setOpen: changeOpen })
        : props.children}

      <Dialog
        modalType="non-modal"
        open={open}
        onOpenChange={(_event, data) => changeOpen(data.open)}
      >
        <DialogSurface className={classes.surface}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              return userForm.handleSubmit();
            }}
          >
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

              {tab === 'modules' ? (
                <ModulesTab tabs={tabList} />
              ) : (
                <>
                  <DialogContent>
                    {tabList}

                    {tab === 'permissions' && <RolePermissionsTable isGamemaster={isGamemaster} />}
                    {tab === 'users' && (
                      <>
                        <div className={classes.intro}>{isGamemaster && <InviteLinkButton />}</div>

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
                                const isMe = !!row.id && row.id === me?.id;
                                const isLocked =
                                  !isGamemaster && saved?.permission === Permission.Gamemaster;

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
                                            saved && userSettings.canEdit(saved)
                                              ? () => userSettings.open(saved.id)
                                              : undefined
                                          }
                                        />
                                      )}
                                    </userForm.Subscribe>

                                    <userForm.Field
                                      name={`users[${i}].name`}
                                      validators={{
                                        onChange: ({ value }) =>
                                          isNullOrWhitespace(value)
                                            ? t('users.error.nameRequired')
                                            : undefined,
                                      }}
                                    >
                                      {(field) => (
                                        <Field
                                          className={classes.cell}
                                          validationState={
                                            field.state.meta.isValid ? 'none' : 'error'
                                          }
                                          validationMessage={field.state.meta.errors.join(', ')}
                                          hint={
                                            saved?.alias
                                              ? t('users.alias', { alias: saved.alias })
                                              : undefined
                                          }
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
                                        <userForm.Subscribe
                                          selector={(s) => s.values.users[i]?.permission}
                                        >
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
                      </>
                    )}
                  </DialogContent>

                  {tab === 'users' ? (
                    <>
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
                          selector={(state) => [
                            state.canSubmit,
                            state.isSubmitting,
                            state.isPristine,
                          ]}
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
                    </>
                  ) : (
                    // Permissions are saved as they are changed.
                    <DialogActions position="end">
                      <DialogTrigger
                        disableButtonEnhancement
                        action="close"
                      >
                        <Button appearance="secondary">{t('common.close')}</Button>
                      </DialogTrigger>
                    </DialogActions>
                  )}
                </>
              )}
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
