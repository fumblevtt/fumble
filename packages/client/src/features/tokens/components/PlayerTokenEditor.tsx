import { useCanChangeUser } from '@client/api/permissions';
import {
  type AvatarImage,
  storedAvatar,
  useUpdatePlayerSettings,
} from '@client/api/player/useSettings';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { PortraitEditor } from '@client/components/Appearance/PortraitEditor';
import { UserColorField } from '@client/components/Appearance/UserColorField';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { usePaletteRgb, useUserRgb } from '@client/utils/userAppearance';
import {
  DEFAULT_CROP,
  displayName,
  formatColor,
  nameColor,
  parseColor,
  type TokenTemplate,
} from '@fumblevtt/shared';
import { Field, Input } from '@fluentui/react-components';
import { useState } from 'react';
import type { PlayerDTO } from '@server/modules/player/model';
import { useTranslation } from 'react-i18next';
import { TokenDialog, TokenShapeFields } from './TokenDialog';

type Profile = { alias: string; color: string | null; avatar?: AvatarImage | null };

const profileOf = (player: PlayerDTO): Profile => ({
  alias: player.alias ?? '',
  color: parseColor(player.color)?.value ?? null,
});

export function PlayerTokenEditor({
  token: initialToken,
  player,
  pending,
  onSave,
  onClose,
}: {
  token: TokenTemplate;
  player: PlayerDTO;
  pending: boolean;
  onSave: (token: TokenTemplate) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const updateSettings = useUpdatePlayerSettings(roomId);
  const editsPlayer = useCanChangeUser(roomId)(player);
  const paletteRgb = usePaletteRgb();
  const userRgb = useUserRgb();
  const [token, setToken] = useState(initialToken);
  const [profile, setProfile] = useState(() => profileOf(player));
  const busy = pending || updateSettings.isPending;
  const saved = profileOf(player);
  const profileChanged =
    profile.alias.trim() !== saved.alias.trim() ||
    profile.color !== saved.color ||
    profile.avatar !== undefined;
  const image = profile.avatar === undefined ? storedAvatar(player) : profile.avatar;
  const preview = { name: player.name, alias: profile.alias, color: profile.color };

  const changeAvatar = (avatar: AvatarImage | null) => {
    if (profile.avatar?.file && profile.avatar.url !== avatar?.url) {
      URL.revokeObjectURL(profile.avatar.url);
    }
    setProfile({ ...profile, avatar });
  };

  const submit = () => {
    if (!profileChanged) {
      onSave(token);
      return;
    }
    updateSettings.mutate(
      {
        userId: player.id === me?.id ? undefined : player.id,
        alias: profile.alias.trim() || null,
        color: profile.color,
        avatar: profile.avatar,
      },
      {
        onSuccess: () => onSave(token),
        onError: (error) =>
          showToast({ intent: 'error', title: t('settings.saveFailed'), text: error.message }),
      },
    );
  };

  return (
    <TokenDialog
      title={t('tokens.editor.editPlayer', { name: displayName(player) })}
      hint={editsPlayer ? t('tokens.editor.playerSettings') : t('tokens.editor.followsPlayer')}
      busy={busy}
      canSave
      onSubmit={submit}
      onClose={onClose}
      portrait={
        <PortraitEditor
          image={image?.url ?? null}
          crop={image?.crop ?? DEFAULT_CROP}
          name={displayName(preview)}
          ringColor={formatColor(userRgb(preview), 'hex')}
          ringWidth={token.ringWidth}
          disabled={busy || !editsPlayer}
          onCropChange={(crop) => {
            if (image) changeAvatar({ ...image, crop });
          }}
          onPick={(file) =>
            changeAvatar({ file, url: URL.createObjectURL(file), crop: DEFAULT_CROP })
          }
          onRemove={() => changeAvatar(null)}
        />
      }
    >
      <Field label={t('settings.alias.label')}>
        <Input
          disabled={busy || !editsPlayer}
          value={profile.alias}
          placeholder={player.name}
          maxLength={100}
          onChange={(_, data) => setProfile({ ...profile, alias: data.value })}
        />
      </Field>
      <Field label={t('settings.color.label')}>
        <UserColorField
          disabled={busy || !editsPlayer}
          color={profile.color}
          defaultRgb={paletteRgb(nameColor(player.name))}
          onChange={(color) => setProfile({ ...profile, color })}
        />
      </Field>
      <TokenShapeFields
        token={token}
        disabled={busy}
        onChange={setToken}
      />
    </TokenDialog>
  );
}
