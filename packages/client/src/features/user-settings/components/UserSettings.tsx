import { type AvatarImage, useUpdatePlayerSettings } from '@client/api/player/useSettings';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { AvatarProfile } from '@client/components/Appearance/AvatarProfile';
import { UserColorField } from '@client/components/Appearance/UserColorField';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { type Language, LANGUAGES } from '@client/lib/i18n';
import { type ThemePreference, useThemeStore } from '@client/stores/theme';
import {
  useUserSettingsState,
  useUserSettingsStore,
} from '@client/features/user-settings/stores/userSettings';
import { usePaletteRgb, type UserAppearance } from '@client/utils/userAppearance';
import {
  DEFAULT_CROP,
  displayName,
  type ImageCrop,
  nameColor,
  parseColor,
  Permission,
  RolePermission,
} from '@fumblevtt/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  makeStyles,
  Option,
  Radio,
  RadioGroup,
  tokens,
} from '@fluentui/react-components';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  surface: { maxWidth: '640px' },
  content: {
    display: 'grid',
    gridTemplateColumns: '200px 1fr',
    gap: tokens.spacingHorizontalXXL,
    alignItems: 'start',
    '@media (max-width: 600px)': { gridTemplateColumns: '1fr', justifyItems: 'center' },
  },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    width: '100%',
    minWidth: 0,
  },
});

type Draft = {
  alias: string;
  color: string | null;
  language: Language;
  theme: ThemePreference;
  avatar?: AvatarImage | null;
};

type SettingsUser = UserAppearance & {
  id: string;
  avatarSourceUrl?: string | null;
  avatarCrop?: ImageCrop | null;
};

function storedAvatar(user: SettingsUser): AvatarImage | null {
  const url = user.avatarSourceUrl ?? user.avatarUrl;
  return url ? { url, crop: user.avatarCrop ?? DEFAULT_CROP } : null;
}

function UserSettingsBody({ user, onClose }: { user: SettingsUser; onClose: () => void }) {
  const classes = useStyles();
  const { t, i18n } = useTranslation();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const updateSettings = useUpdatePlayerSettings(roomId);
  const paletteRgb = usePaletteRgb();
  const isSelf = user.id === me?.id;
  const can = useCan(roomId);
  const editsProfile = !isSelf || can(RolePermission.ManageSettings);

  const [draft, setDraft] = useState<Draft>(() => ({
    alias: user.alias ?? '',
    color: parseColor(user.color)?.value ?? null,
    language: LANGUAGES.find((language) => language === i18n.resolvedLanguage) ?? 'en-US',
    theme: useThemeStore.getState().theme,
  }));
  const applyPreferences = () => {
    void i18n.changeLanguage(draft.language);
    useThemeStore.getState().setTheme(draft.theme);
  };

  const pickedImageUrl = draft.avatar?.file ? draft.avatar.url : undefined;
  useEffect(() => {
    return () => {
      if (pickedImageUrl) URL.revokeObjectURL(pickedImageUrl);
    };
  }, [pickedImageUrl]);

  const save = () => {
    if (!editsProfile) {
      applyPreferences();
      onClose();
      return;
    }
    updateSettings.mutate(
      {
        userId: isSelf ? undefined : user.id,
        alias: draft.alias.trim() || null,
        color: draft.color,
        avatar: draft.avatar,
      },
      {
        onSuccess: () => {
          if (isSelf) applyPreferences();
          onClose();
        },
        onError: (error) =>
          showToast({ intent: 'error', title: t('settings.saveFailed'), text: error.message }),
      },
    );
  };

  const image = draft.avatar === undefined ? storedAvatar(user) : draft.avatar;
  const preview: UserAppearance = { name: user.name, alias: draft.alias, color: draft.color };

  return (
    <DialogBody>
      <DialogTitle>
        {isSelf ? t('settings.title') : t('users.settings.title', { name: displayName(user) })}
      </DialogTitle>
      <DialogContent className={classes.content}>
        <AvatarProfile
          preview={preview}
          image={image}
          disabled={updateSettings.isPending || !editsProfile}
          onImageChange={(avatar) => setDraft({ ...draft, avatar })}
        />
        <div className={classes.fields}>
          <Field
            label={t('settings.alias.label')}
            hint={isSelf ? t('settings.alias.hint') : t('users.settings.aliasHint')}
          >
            <Input
              disabled={!editsProfile}
              value={draft.alias}
              placeholder={user.name}
              maxLength={100}
              onChange={(_, data) => setDraft({ ...draft, alias: data.value })}
            />
          </Field>

          <Field
            label={t('settings.color.label')}
            hint={isSelf ? t('settings.color.hint') : t('users.settings.colorHint')}
          >
            <UserColorField
              disabled={!editsProfile}
              color={draft.color}
              defaultRgb={paletteRgb(nameColor(user.name))}
              onChange={(color) => setDraft({ ...draft, color })}
            />
          </Field>

          {isSelf && (
            <Field label={t('settings.theme.label')}>
              <RadioGroup
                layout="horizontal"
                value={draft.theme}
                onChange={(_, data) => setDraft({ ...draft, theme: data.value as ThemePreference })}
              >
                <Radio
                  value="system"
                  label={t('settings.theme.system')}
                />
                <Radio
                  value="light"
                  label={t('settings.theme.light')}
                />
                <Radio
                  value="dark"
                  label={t('settings.theme.dark')}
                />
              </RadioGroup>
            </Field>
          )}
          {isSelf ? (
            <Field label={t('settings.language.label')}>
              <Dropdown
                value={t(`settings.language.${draft.language}`)}
                selectedOptions={[draft.language]}
                onOptionSelect={(_, data) => {
                  const language = LANGUAGES.find((language) => language === data.optionValue);
                  if (language) setDraft({ ...draft, language });
                }}
              >
                {LANGUAGES.map((language) => (
                  <Option
                    key={language}
                    value={language}
                  >
                    {t(`settings.language.${language}`)}
                  </Option>
                ))}
              </Dropdown>
            </Field>
          ) : null}
        </div>
      </DialogContent>
      <DialogActions>
        <Button
          appearance="secondary"
          onClick={onClose}
        >
          {t('common.cancel')}
        </Button>
        <Button
          appearance="primary"
          disabled={updateSettings.isPending}
          onClick={save}
        >
          {t('common.save')}
        </Button>
      </DialogActions>
    </DialogBody>
  );
}

export interface UserSettingsDialogProps {
  user: SettingsUser;
  open: boolean;
  onClose: () => void;
}

export function UserSettingsDialog({ user, open, onClose }: UserSettingsDialogProps) {
  const classes = useStyles();
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface className={classes.surface}>
        <UserSettingsBody
          user={user}
          onClose={onClose}
        />
      </DialogSurface>
    </Dialog>
  );
}

export function useUserSettings() {
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const can = useCan(roomId);
  const store = useUserSettingsStore();
  const canEdit = (user: { id: string; permission: Permission }) => {
    if (!me) return false;
    if (user.id === me.id) return true;
    return (
      can(RolePermission.ManageUsers) &&
      (user.permission !== Permission.Gamemaster || me.permission === Permission.Gamemaster)
    );
  };
  return { canEdit, open: store.getState().open };
}

export function UserSettingsHost() {
  const roomId = useRoomId();
  const store = useUserSettingsStore();
  const userId = useUserSettingsState((state) => state.userId);
  const { data: users } = useRoomUsers(roomId);
  const user = users?.find((candidate) => candidate.id === userId);
  if (!user) return null;
  return (
    <UserSettingsDialog
      key={user.id}
      user={user}
      open
      onClose={store.getState().close}
    />
  );
}
