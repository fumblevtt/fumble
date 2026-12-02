import { t } from 'elysia';
import { RoomModuleModel } from '../room-module/model';

export namespace RoomModel {
  export type Entity = {
    id: string;
    owner_id: string;
    active_scene_id: string;
    name: string;
    description: string;
    image?: string;
    next_game_at?: number | string;
    created_by: string;
    created_at: number;
    updated_by: string;
    updated_at: number;
  };

  export const model = t.Object({
    id: t.String(),
    ownerId: t.String(),
    activeSceneId: t.String(),
    name: t.String(),
    description: t.Optional(t.Nullable(t.String())),
    image: t.Optional(t.Nullable(t.String())),
    nextGameAt: t.Optional(t.Nullable(t.Date())),
  });

  export const listItemModel = t.Composite([
    model,
    t.Object({
      isCreator: t.Boolean(),
      canManage: t.Boolean(),
      creatorName: t.Nullable(t.String()),
    }),
  ]);

  export const roomInputModel = t.Object({
    name: t.String({ maxLength: 200 }),
    description: t.Optional(t.String({ maxLength: 5000 })),
    /** null takes the next game off the calendar. */
    nextGameAt: t.Optional(t.Nullable(t.Date())),
    image: t.Optional(t.File({ maxSize: '10m' })),
  });

  export const moduleDownloads = t.Array(RoomModuleModel.downloadId, { maxItems: 20 });

  /** Sent as a JSON string of `moduleDownloads`, since a form carrying an image cannot carry objects; Elysia parses it in forms. */
  export const roomCreateModel = t.Object({
    ...roomInputModel.properties,
    modules: t.Optional(t.Union([moduleDownloads, t.String({ maxLength: 50_000 })])),
  });

  export function fromDB(dbModel: Entity): RoomDTO {
    return {
      id: dbModel.id,
      ownerId: dbModel.owner_id,
      activeSceneId: dbModel.active_scene_id,
      name: dbModel.name,
      description: dbModel.description,
      image: dbModel.image,
      nextGameAt:
        dbModel.next_game_at != null
          ? new Date(
              typeof dbModel.next_game_at === 'number'
                ? dbModel.next_game_at * 1000
                : dbModel.next_game_at,
            )
          : // null, not left out: the lobby merges updates into what it has, so a missing key
            // would keep a cleared date.
            null,
    };
  }

  export const joinInfoModel = t.Object({
    name: t.String(),
    image: t.Optional(t.Nullable(t.String())),
    players: t.Array(
      t.Object({
        id: t.String(),
        name: t.String(),
        isPasswordProtected: t.Boolean(),
      }),
    ),
  });
}

export type RoomDTO = typeof RoomModel.model.static;
export type RoomListItemDTO = typeof RoomModel.listItemModel.static;
export type RoomJoinInfoDTO = typeof RoomModel.joinInfoModel.static;
export type RoomInputModel = typeof RoomModel.roomInputModel.static;
export type RoomCreateModel = typeof RoomModel.roomCreateModel.static;

export namespace ShareLinkModel {
  export type Entity = {
    id: string;
    token: string;
    room_id: string;
    created_by: string;
    created_at: number;
  };

  export const model = t.Object({
    id: t.String(),
    token: t.String(),
    roomId: t.String(),
    createdBy: t.String(),
    createdAt: t.Date(),
  });

  export function fromDB(dbModel: Entity): ShareLinkDTO {
    return {
      id: dbModel.id,
      token: dbModel.token,
      roomId: dbModel.room_id,
      createdBy: dbModel.created_by,
      createdAt: new Date(dbModel.created_at * 1000),
    };
  }
}
export type ShareLinkDTO = typeof ShareLinkModel.model.static;
