import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import { parseColor, Permission } from '@fumblevtt/shared';
import { t } from 'elysia';
import { imageCropModel, imageCropProperties, imageCropValidator } from '@server/utils/image-crop';

const avatarUrl = (roomId: string, file: string | null | undefined) =>
  file ? `/api/rooms/${roomId}/avatars/${file}` : null;

function parseCrop(crop: string | null | undefined) {
  if (!crop) return null;
  try {
    const parsed: unknown = JSON.parse(crop);
    return imageCropValidator.Check(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export namespace PlayerModel {
  export type Entity = {
    id: string;
    room_id: string;
    scene_id: string;
    active_scene_id: string;
    name: string;
    permission: Permission;
    password?: string;
    avatar?: string | null;
    avatar_source?: string | null;
    avatar_crop?: string | null;
    color?: string | null;
    alias?: string | null;
    created_at: Date;
    updated_at: Date;
  };

  export const model = t.Object({
    id: t.String(),
    roomId: t.String(),
    sceneId: t.Nullable(t.String()),
    activeSceneId: t.Nullable(t.String()),
    sceneIds: t.Array(t.String()),
    focusedSceneId: t.Nullable(t.String()),
    name: t.String(),
    alias: t.Nullable(t.String()),
    color: t.Nullable(t.String()),
    avatarUrl: t.Nullable(t.String()),
    avatarSourceUrl: t.Nullable(t.String()),
    avatarCrop: t.Nullable(imageCropModel),
    permission: t.Enum(Permission),
    isOnline: t.Boolean(),
    isPasswordProtected: t.Boolean(),
  });

  export const updateModel = t.Object({
    id: t.Optional(t.String({ maxLength: 64 })),
    name: t.String({ minLength: 1, maxLength: 100 }),
    permission: t.Enum(Permission),
    password: t.Optional(t.Nullable(t.String())),
  });

  export function fromEntity(dbModel: Entity): PlayerDTO {
    const room = RoomStore.getRoom(dbModel.room_id);
    const { sceneIds, focusedSceneId } = SocketStore.presence({
      roomId: dbModel.room_id,
      userId: dbModel.id,
    });
    return {
      id: dbModel.id,
      roomId: dbModel.room_id,
      sceneId: dbModel.scene_id,
      activeSceneId: dbModel.active_scene_id,
      sceneIds,
      focusedSceneId,
      name: dbModel.name,
      alias: dbModel.alias ?? null,
      color: parseColor(dbModel.color)?.value ?? null,
      avatarUrl: avatarUrl(dbModel.room_id, dbModel.avatar),
      avatarSourceUrl: avatarUrl(dbModel.room_id, dbModel.avatar_source),
      avatarCrop: parseCrop(dbModel.avatar_crop),
      permission: dbModel.permission,
      isOnline: Object.values(room.users).includes(dbModel.id),
      isPasswordProtected: !!dbModel.password?.length,
    };
  }
}

export const playerSettingsModel = t.Object({
  alias: t.Optional(t.Nullable(t.String({ maxLength: 100 }))),
  color: t.Optional(t.Nullable(t.String({ maxLength: 64 }))),
});

export const playerAvatarModel = t.Object({
  image: t.File({ maxSize: '5m' }),
  source: t.Optional(t.File({ maxSize: '10m' })),
  crop: t.Optional(t.ObjectString(imageCropProperties)),
});

export type PlayerDTO = typeof PlayerModel.model.static;
export type PlayerUpdateModel = typeof PlayerModel.updateModel.static;
export type PlayerSettingsModel = typeof playerSettingsModel.static;
export type PlayerAvatarModel = typeof playerAvatarModel.static;
