import { mutationKeys } from '@client/api/mutationKeys';
import { apiError } from '@client/api/response';
import i18n from '@client/lib/i18n';
import { limitImageSize, resizeAvatar } from '@client/utils/userAppearance';
import { DEFAULT_CROP, type ImageCrop } from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { playerClient } from '../clients/player';
import { queryKeys } from '../queryKeys';

export type AvatarImage = { url: string; crop: ImageCrop; file?: Blob };

export function storedAvatar(user: {
  avatarUrl?: string | null;
  avatarSourceUrl?: string | null;
  avatarCrop?: ImageCrop | null;
}): AvatarImage | null {
  const url = user.avatarSourceUrl ?? user.avatarUrl;
  return url ? { url, crop: user.avatarCrop ?? DEFAULT_CROP } : null;
}

export type PlayerSettings = {
  userId?: string;
  alias?: string | null;
  color?: string | null;
  avatar?: AvatarImage | null;
};

const MAX_SOURCE_SIDE = 2048;

async function originalOf({ file, url }: AvatarImage): Promise<Blob> {
  if (file) return file;
  const response = await fetch(url);
  if (!response.ok) throw new Error(i18n.t('settings.avatar.invalid'));
  return response.blob();
}

async function toAvatarUpload(avatar: AvatarImage) {
  const original = await originalOf(avatar);
  const [image, source] = await Promise.all([
    resizeAvatar(original, avatar.crop),
    limitImageSize(original, MAX_SOURCE_SIDE),
  ]);
  if (!image) throw new Error(i18n.t('settings.avatar.invalid'));
  return {
    image: new File([image], 'avatar', { type: image.type }),
    source: new File([source], 'avatar-source', { type: source.type }),
    crop: avatar.crop,
  };
}

export function useUpdatePlayerSettings(roomId: string) {
  return useMutation({
    mutationKey: mutationKeys.room(roomId).settings,
    mutationFn: async ({ userId, avatar, ...settings }: PlayerSettings) => {
      const upload = avatar ? await toAvatarUpload(avatar) : avatar;
      const room = playerClient.rooms({ id: roomId });
      const user = userId ? room.users({ userId }) : null;

      const { error } = user
        ? await user.settings.patch(settings)
        : await room.players.me.patch(settings);
      if (error) throw apiError(error);

      if (upload === undefined) return;
      const avatarApi = user ? user.avatar : room.players.me.avatar;
      const { error: avatarError } = upload
        ? await avatarApi.put(upload)
        : await avatarApi.delete();
      if (avatarError) throw apiError(avatarError);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).me }),
        queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).users }),
      ]),
  });
}
