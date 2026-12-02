import { parseColor, Permission, WebsocketEvents } from '@fumblevtt/shared';
import { db } from '@server/db/client';
import { STORAGE } from '@server/config/storage';
import { rm } from 'node:fs/promises';
import {
  BadRequestError,
  ForbiddenError,
  GamemasterRequiredError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { SocketNotReadyError } from '@server/exceptions/SocketNotReadyError';
import { joinScene, socketServerRef, applyRoleChange } from '@server/socket';
import { notifyLobby } from '@server/socket-server';
import { Sessions } from '@server/auth/session';
import { getCurrentRole } from '@server/auth/role';
import { SceneHosts } from '@server/board/scene-host';
import { SocketStore } from '@server/store/socket';
import { RoomService } from '../room/service';
import type { PlayerAvatarModel, PlayerSettingsModel, PlayerUpdateModel } from './model';
import { PlayerModel } from './model';

import { imageFormat } from '@server/utils/image-format';
export { imageTypeOf as avatarTypeOf } from '@server/utils/image-format';

async function deleteAvatarFiles(roomId: string, entity: PlayerModel.Entity) {
  const files = [entity.avatar, entity.avatar_source].flatMap((file) => (file ? [file] : []));
  await Promise.all(files.map((file) => rm(STORAGE.getAvatarPath(roomId, file), { force: true })));
}

async function avatarFileName(image: File) {
  const format = imageFormat(new Uint8Array(await image.slice(0, 16).arrayBuffer()));
  if (!format) throw new BadRequestError('Not an image');
  return `${crypto.randomUUID()}.${format.extension}`;
}

export abstract class PlayerService {
  static getEntity({ userId, roomId }: { userId: string; roomId: string }) {
    return db
      .query<PlayerModel.Entity, { $id: string; $roomId: string }>(
        `SELECT * FROM player WHERE id = $id AND room_id = $roomId`,
      )
      .get({ $id: userId, $roomId: roomId });
  }

  static get({ userId, roomId }: { userId: string; roomId: string }) {
    const dbUser = this.getEntity({ userId, roomId });
    return dbUser ? PlayerModel.fromEntity(dbUser) : null;
  }

  static async create({
    roomId,
    name,
    permission,
  }: {
    roomId: string;
    name: string;
    permission: Permission;
  }) {
    const userId = crypto.randomUUID();
    const room = RoomService.getById(roomId);

    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission, password) VALUES ($id, $roomId, $sceneId, $activeSceneId, $name, $permission, $password)`,
    ).run({
      $id: userId,
      $roomId: roomId,
      $sceneId: room.activeSceneId,
      $activeSceneId: room.activeSceneId,
      $name: name,
      $permission: permission,
      $password: null,
    });

    socketServerRef.current?.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['create', userId]);
    notifyLobby(roomId);
    return this.get({ userId, roomId });
  }

  static getByRoomId(roomId: string) {
    const users = db
      .query<PlayerModel.Entity, { $roomId: string }>(
        `SELECT * FROM player WHERE room_id = $roomId`,
      )
      .all({ $roomId: roomId });

    return users.map(PlayerModel.fromEntity);
  }

  static async login({
    userId,
    roomId,
    password,
  }: {
    userId: string;
    roomId: string;
    password?: string;
  }) {
    const dbUser = this.getEntity({ userId, roomId });
    if (!dbUser) throw new ResourceNotFoundError();

    const isValid =
      dbUser.password == null ||
      (!!password && (await Bun.password.verify(password, dbUser.password)));
    if (!isValid) throw new UnauthorizedError();

    return PlayerModel.fromEntity(dbUser);
  }

  static async navigate({
    roomId,
    sceneId,
    userId,
  }: {
    roomId: string;
    sceneId: string;
    userId: string;
  }) {
    // Load first so a failure leaves the DB and the socket's scene in sync.
    await SceneHosts.load(roomId, sceneId);
    this.setSceneId({ roomId, userId, sceneId });

    const sockets = SocketStore.getSockets({ roomId, userId }).filter(
      (socket) => socket.data.follows,
    );
    if (sockets.length === 0) {
      socketServerRef.current?.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['update', [userId]]);
      notifyLobby(roomId);
      return;
    }

    const server = socketServerRef.current;
    if (!server) throw new SocketNotReadyError();
    for (const socket of sockets) await joinScene(server, socket, sceneId, { moved: true });
  }

  static setSceneId({
    roomId,
    userId,
    sceneId,
  }: {
    roomId: string;
    userId: string;
    sceneId: string;
  }) {
    db.query(`UPDATE player SET scene_id = $sceneId WHERE id = $id AND room_id = $roomId`).run({
      $sceneId: sceneId,
      $id: userId,
      $roomId: roomId,
    });
  }

  static async summon({
    roomId,
    sceneId,
    userIds,
  }: {
    roomId: string;
    sceneId: string;
    userIds: string[];
  }) {
    // Validate all players before moving anyone.
    for (const userId of userIds) {
      if (!this.getEntity({ userId, roomId })) throw new ResourceNotFoundError('Player not found');
    }
    for (const userId of new Set(userIds)) await this.navigate({ roomId, sceneId, userId });
  }

  static async saveUsers(
    roomId: string,
    users: PlayerUpdateModel[],
    { managesGamemasters, keepSession }: { managesGamemasters: boolean; keepSession?: string },
  ) {
    if (!managesGamemasters) {
      for (const update of users) {
        const existing = update.id ? this.getEntity({ userId: update.id, roomId }) : null;
        const changesGamemaster =
          existing?.permission === Permission.Gamemaster
            ? update.permission !== Permission.Gamemaster ||
              update.name !== existing.name ||
              (update.password !== undefined && update.password !== '')
            : update.permission === Permission.Gamemaster;
        if (changesGamemaster) throw new ForbiddenError('Only gamemasters can manage gamemasters');
      }
    }
    await this.updateUsers({ users, roomId });
    for (const user of users) {
      if (user.id && user.password) {
        Sessions.endAll({ kind: 'player', subjectId: user.id, roomId }, keepSession);
      }
    }
  }

  static removeUser(roomId: string, userId: string, managesGamemasters: boolean) {
    if (!managesGamemasters && getCurrentRole({ userId, roomId }) === Permission.Gamemaster) {
      throw new ForbiddenError('Only gamemasters can remove gamemasters');
    }
    this.deleteUser({ roomId, userId });
  }

  static async updateUsers({ roomId, users }: { roomId: string; users: PlayerUpdateModel[] }) {
    if (!users.some((u) => u.permission === Permission.Gamemaster)) {
      throw new GamemasterRequiredError();
    }

    const room = RoomService.getById(roomId);
    const passwords = await Promise.all(
      users.map(async (user) => (user.password ? Bun.password.hash(user.password) : user.password)),
    );

    const updateStmt = db.prepare(
      `UPDATE player SET name = $name, permission = $permission, password = $password WHERE id = $id AND room_id = $roomId`,
    );
    const updateKeepPasswordStmt = db.prepare(
      `UPDATE player SET name = $name, permission = $permission WHERE id = $id AND room_id = $roomId`,
    );
    const createStmt = db.prepare(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission, password) VALUES ($id, $roomId, $sceneId, $activeSceneId, $name, $permission, $password)`,
    );

    const updatedUserIds = db.transaction(() =>
      users.map((user, index) => {
        const password = passwords[index];
        if (!user.id) {
          const id = crypto.randomUUID();
          createStmt.run({
            $id: id,
            $roomId: roomId,
            $sceneId: room.activeSceneId,
            $activeSceneId: room.activeSceneId,
            $name: user.name,
            $permission: user.permission,
            $password: password || null,
          });
          return id;
        }

        const params = {
          $id: user.id,
          $name: user.name,
          $permission: user.permission,
          $roomId: roomId,
        };
        if (password === undefined || password === '') updateKeepPasswordStmt.run(params);
        else updateStmt.run({ ...params, $password: password });
        return user.id;
      }),
    )();

    const server = socketServerRef.current;
    if (!server) throw new SocketNotReadyError();
    for (const user of users) {
      if (user.id) await applyRoleChange({ roomId, userId: user.id });
    }
    server.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['update', updatedUserIds]);
    notifyLobby(roomId);
  }

  static updateSettings(
    { userId, roomId }: { userId: string; roomId: string },
    settings: PlayerSettingsModel,
  ) {
    const entity = this.getEntity({ userId, roomId });
    if (!entity) throw new ResourceNotFoundError();

    const alias = settings.alias === undefined ? entity.alias : settings.alias?.trim() || null;
    const parsed = settings.color ? parseColor(settings.color) : null;
    if (settings.color && !parsed) throw new BadRequestError('Not a hex, rgb or hsl color');
    const color = settings.color === undefined ? entity.color : (parsed?.value ?? null);
    db.query(
      `UPDATE player SET alias = $alias, color = $color, updated_at = unixepoch('subsec') WHERE id = $id AND room_id = $roomId`,
    ).run({ $alias: alias ?? null, $color: color ?? null, $id: userId, $roomId: roomId });

    socketServerRef.current?.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['update', [userId]]);
    notifyLobby(roomId);
    return this.get({ userId, roomId });
  }

  static async setAvatar(
    { userId, roomId }: { userId: string; roomId: string },
    { image, source, crop }: PlayerAvatarModel,
  ) {
    const entity = this.getEntity({ userId, roomId });
    if (!entity) throw new ResourceNotFoundError();

    // A fresh name per upload, so cached old images are never shown.
    const file = await avatarFileName(image);
    const sourceFile = source ? await avatarFileName(source) : null;
    await Bun.write(STORAGE.getAvatarPath(roomId, file), image);
    if (source && sourceFile) await Bun.write(STORAGE.getAvatarPath(roomId, sourceFile), source);
    db.query(
      `UPDATE player SET avatar = $avatar, avatar_source = $source, avatar_crop = $crop WHERE id = $id AND room_id = $roomId`,
    ).run({
      $avatar: file,
      $source: sourceFile,
      $crop: crop ? JSON.stringify(crop) : null,
      $id: userId,
      $roomId: roomId,
    });
    await deleteAvatarFiles(roomId, entity);

    socketServerRef.current?.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['update', [userId]]);
    notifyLobby(roomId);
    return this.get({ userId, roomId });
  }

  static async removeAvatar({ userId, roomId }: { userId: string; roomId: string }) {
    const entity = this.getEntity({ userId, roomId });
    if (!entity) throw new ResourceNotFoundError();

    db.query(
      `UPDATE player SET avatar = NULL, avatar_source = NULL, avatar_crop = NULL WHERE id = $id AND room_id = $roomId`,
    ).run({ $id: userId, $roomId: roomId });
    await deleteAvatarFiles(roomId, entity);

    socketServerRef.current?.to(roomId).emit(WebsocketEvents.USER_UPDATE, ['update', [userId]]);
    notifyLobby(roomId);
    return this.get({ userId, roomId });
  }

  static deleteUser({ userId, roomId }: { userId: string; roomId: string }) {
    const user = this.getEntity({ userId, roomId });
    if (!user) throw new ResourceNotFoundError();

    if (user.permission === Permission.Gamemaster) {
      const gamemasters = db
        .query(`SELECT 1 FROM player WHERE room_id = $roomId AND permission = 'Gamemaster'`)
        .all({ $roomId: roomId });
      if (gamemasters.length <= 1) throw new GamemasterRequiredError();
    }

    db.transaction(() => {
      // The room's owner may go once another gamemaster is there: the room passes to them.
      db.query(
        `UPDATE room SET owner_id = (
           SELECT id FROM player
           WHERE room_id = $roomId AND permission = 'Gamemaster' AND id != $id
           ORDER BY rowid LIMIT 1
         ) WHERE id = $roomId AND owner_id = $id`,
      ).run({ $id: userId, $roomId: roomId });
      db.query(`DELETE FROM player WHERE id = $id AND room_id = $roomId`).run({
        $id: userId,
        $roomId: roomId,
      });
    })();
    Sessions.endAll({ kind: 'player', subjectId: userId, roomId });
    void deleteAvatarFiles(roomId, user);
    // Their character rows went with the player.
    void rm(STORAGE.getCharacterDir(roomId, userId), { recursive: true, force: true });
    void rm(STORAGE.getNoteDir(roomId, userId), { recursive: true, force: true });

    const sockets = SocketStore.getSockets({ userId, roomId });
    socketServerRef.current
      ?.to(roomId)
      .except(sockets.map((socket) => socket.id))
      .emit(WebsocketEvents.USER_UPDATE, ['delete', userId]);
    notifyLobby(roomId);
    SocketStore.disconnect({ userId, roomId });
  }
}
