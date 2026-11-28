import { isNullOrWhitespace, Permission } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import {
  BadRequestError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { InternalServerError } from 'elysia';
import { readdir, rm } from 'node:fs/promises';
import type { PlayerModel } from '../player/model';
import { TypeCompiler } from 'elysia/type-system';
import { RoomModuleService } from '@server/modules/room-module/service';
import { SceneService } from '../scene/service';
import { AccountService } from '../auth/service';
import type { RoomCreateModel, RoomInputModel, RoomListItemDTO, ShareLinkModel } from './model';
import { RoomModel } from './model';
import { InviteAuthentication } from '@server/auth';

// Images are served by extension, so anything else (e.g. .html, .svg) could run scripts.
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']);

async function handleImage(roomId: string, image?: string | File | null): Promise<string | null> {
  if (!image) return null;
  const extension = (typeof image === 'string' ? image : image.name)
    .split('.')
    .pop()
    ?.toLowerCase();
  if (!extension || !IMAGE_EXTENSIONS.has(extension)) {
    throw new BadRequestError('Image must be PNG, JPEG, GIF, WebP or AVIF');
  }
  const fileName = `${crypto.randomUUID()}.${extension}`;
  await Bun.write(STORAGE.getRoomFilePath(roomId, fileName), image);
  return `/${roomId}/${fileName}`;
}

async function deleteImage(roomId: string, image: string) {
  const [folder, fileName, ...rest] = image.replace(/^\//, '').split('/');
  if (folder !== roomId || !fileName || rest.length > 0) return;
  await rm(STORAGE.getRoomFilePath(roomId, fileName), { force: true });
}

const hashInviteToken = (token: string) =>
  new Bun.CryptoHasher('sha256').update(token).digest('hex');

const moduleDownloads = TypeCompiler.Compile(RoomModel.moduleDownloads);

function parseModuleDownloads(modules: RoomCreateModel['modules']) {
  if (typeof modules !== 'string') return modules ?? [];
  let sources: unknown;
  try {
    sources = JSON.parse(modules);
  } catch {
    throw new BadRequestError('Modules must be a JSON list');
  }
  if (!moduleDownloads.Check(sources)) throw new BadRequestError('Invalid modules');
  return sources;
}

export abstract class RoomService {
  static getEntity(id: string) {
    return db
      .query<RoomModel.Entity, { $id: string }>(`SELECT * FROM room WHERE id = $id`)
      .get({ $id: id });
  }

  static get(id: string, accountId: string) {
    const room = db
      .query<RoomModel.Entity, { $id: string; $accountId: string }>(
        `SELECT room.* FROM room
          JOIN account_room ON account_room.room_id = room.id
          WHERE room.id = $id AND account_room.account_id = $accountId`,
      )
      .get({ $id: id, $accountId: accountId });
    if (!room) throw new UnauthorizedError();
    return RoomModel.fromDB(room);
  }

  static getById(id: string) {
    const room = this.getEntity(id);
    if (!room) throw new ResourceNotFoundError();
    return RoomModel.fromDB(room);
  }

  static list(accountId: string) {
    const rooms = db
      .query<RoomModel.Entity & { creator_name: string | null }, { $accountId: string }>(
        `SELECT room.*, accounts.name AS creator_name FROM room
         JOIN account_room ON account_room.room_id = room.id
         LEFT JOIN accounts ON accounts.id = room.created_by
         WHERE account_room.account_id = $accountId`,
      )
      .all({ $accountId: accountId });

    const isAdministrator = AccountService.isAdministrator(accountId);
    return rooms.map((room): RoomListItemDTO => ({
      ...RoomModel.fromDB(room),
      isCreator: room.created_by === accountId,
      canManage: isAdministrator || room.created_by === accountId,
      creatorName: room.creator_name,
    }));
  }

  static listAll(accountId: string) {
    const rooms = db
      .query<RoomModel.Entity & { creator_name: string | null }, []>(
        `SELECT room.*, accounts.name AS creator_name FROM room
         LEFT JOIN accounts ON accounts.id = room.created_by`,
      )
      .all();

    return rooms.map((room): RoomListItemDTO => ({
      ...RoomModel.fromDB(room),
      isCreator: room.created_by === accountId,
      canManage: true,
      creatorName: room.creator_name,
    }));
  }

  static async create(input: RoomCreateModel, accountId: string) {
    if (isNullOrWhitespace(input.name)) throw new BadRequestError('Name is required');
    // Taken first, so a missing download creates no room.
    const modules = RoomModuleService.take(parseModuleDownloads(input.modules));

    const ownerId = crypto.randomUUID();
    const roomId = crypto.randomUUID();
    const sceneId = crypto.randomUUID();

    const imagePath = await handleImage(roomId, input.image);

    const created = db.transaction(() => {
      db.query('PRAGMA defer_foreign_keys = ON').run();

      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission, password) VALUES ($id, $roomId, $sceneId, $activeSceneId, $name, $permission, $password)`,
      ).run({
        $id: ownerId,
        $roomId: roomId,
        $sceneId: sceneId,
        $activeSceneId: sceneId,
        $name: 'Game Master',
        $permission: Permission.Gamemaster,
        $password: null,
      });

      const room = db
        .query<
          RoomModel.Entity,
          {
            $id: string;
            $name: string;
            $description: string | null;
            $image: string | null;
            $ownerId: string;
            $sceneId: string;
            $createdBy: string;
            $updatedBy: string;
          }
        >(
          `INSERT INTO room (id, name, description, image, owner_id, active_scene_id, created_by, updated_by) VALUES ($id, $name, $description, $image, $ownerId, $sceneId, $createdBy, $updatedBy) RETURNING *`,
        )
        .get({
          $id: roomId,
          $name: input.name.trim(),
          $description: input.description?.trim() ?? null,
          $image: imagePath,
          $ownerId: ownerId,
          $sceneId: sceneId,
          $createdBy: accountId,
          $updatedBy: accountId,
        });
      if (!room) throw new InternalServerError();

      db.query(`INSERT INTO account_room (account_id, room_id) VALUES ($accountId, $roomId)`).run({
        $accountId: accountId,
        $roomId: roomId,
      });

      SceneService.create({ roomId, sceneId });

      return RoomModel.fromDB(room);
    })();
    for (const module of modules) await RoomModuleService.commit(roomId, module);
    return created;
  }

  static async update(id: string, data: RoomInputModel, accountId: string) {
    if (!this.getEntity(id)) throw new ResourceNotFoundError();
    this.assertCanManage(id, accountId);
    return this.write(id, data, accountId);
  }

  /** For room members allowed to manage the room; they have no account to record. */
  static async updateFromRoom(id: string, data: RoomInputModel) {
    return this.write(id, data, null);
  }

  private static async write(id: string, data: RoomInputModel, updatedBy: string | null) {
    const existing = this.getEntity(id);
    if (!existing) throw new ResourceNotFoundError();
    if (isNullOrWhitespace(data.name)) throw new BadRequestError('Name is required');

    const imagePath = data.image ? await handleImage(id, data.image) : existing.image;

    const nextGameAtRaw = data.nextGameAt ?? existing.next_game_at;
    const nextGameAt = nextGameAtRaw ? new Date(nextGameAtRaw) : undefined;

    db.query(
      `UPDATE room SET name = $name, next_game_at = $nextGameAt, description = $description, image = $image, updated_by = $updatedBy, updated_at = unixepoch('subsec') WHERE id = $id`,
    ).run({
      $id: id,
      $name: data.name.trim(),
      $nextGameAt: nextGameAt?.toISOString() ?? null,
      $description: data.description?.trim() ?? existing.description,
      $image: imagePath ?? null,
      $updatedBy: updatedBy ?? existing.updated_by,
    });
    if (data.image && existing.image) await deleteImage(id, existing.image);
    return this.getById(id);
  }

  static async removeImage(id: string, accountId: string) {
    if (!this.getEntity(id)) throw new ResourceNotFoundError();
    this.assertCanManage(id, accountId);
    await this.clearImage(id, accountId);
  }

  static async removeImageFromRoom(id: string) {
    await this.clearImage(id, null);
  }

  private static async clearImage(id: string, updatedBy: string | null) {
    const existing = this.getEntity(id);
    if (!existing) throw new ResourceNotFoundError();

    db.query(
      `UPDATE room SET image = NULL, updated_by = $updatedBy, updated_at = unixepoch('subsec') WHERE id = $id`,
    ).run({ $id: id, $updatedBy: updatedBy ?? existing.updated_by });
    if (existing.image) await deleteImage(id, existing.image);
  }

  static async delete(id: string, accountId: string) {
    if (!this.getEntity(id)) throw new ResourceNotFoundError();
    this.assertCanManage(id, accountId);

    await RoomModuleService.removeAll(id);
    db.query(`DELETE FROM room WHERE id = $id`).run({ $id: id });
    await rm(STORAGE.getRoomRoot(id), { recursive: true, force: true });
  }

  static async getStructure(id: string) {
    return await readdir(STORAGE.getSceneDir(id), {
      recursive: true,
      withFileTypes: true,
    });
  }

  static async nextGame(id: string, date: Date) {
    db.query(`UPDATE room SET next_game_at = $date WHERE id = $id`).run({
      $date: date.toISOString(),
      $id: id,
    });
  }

  static async acceptInvite(token: string, userId?: string) {
    const tokenHash = hashInviteToken(token);

    const link = db
      .query<ShareLinkModel.Entity, { $token: string }>(
        `SELECT * FROM share_links WHERE token = $token`,
      )
      .get({ $token: tokenHash });
    if (!link) throw new ResourceNotFoundError();

    if (!this.getEntity(link.room_id)) throw new ResourceNotFoundError();

    if (userId) {
      db.query(
        `INSERT OR IGNORE INTO account_room (account_id, room_id) VALUES ($accountId, $roomId)`,
      ).run({
        $accountId: userId,
        $roomId: link.room_id,
      });
    }

    return { roomId: link.room_id, linkId: link.id };
  }

  static assertCanManage(roomId: string, accountId: string) {
    const isCreator = db
      .query<number, { $roomId: string; $accountId: string }>(
        `SELECT 1 FROM room WHERE id = $roomId AND created_by = $accountId`,
      )
      .get({ $roomId: roomId, $accountId: accountId });
    if (!isCreator && !AccountService.isAdministrator(accountId)) throw new ForbiddenError();
  }

  static getInviteLink(roomId: string, createdBy: string) {
    const link = db
      .query<Pick<ShareLinkModel.Entity, 'id' | 'token'>, { $roomId: string }>(
        `SELECT id, token FROM share_links WHERE room_id = $roomId`,
      )
      .get({ $roomId: roomId });
    if (!link) return this.resetInviteLink(roomId, createdBy);

    const token = InviteAuthentication.shareLinkToken(link.id);
    if (hashInviteToken(token) !== link.token) return this.resetInviteLink(roomId, createdBy);

    return `/s/${token}`;
  }

  static resetInviteLink(roomId: string, createdBy: string) {
    if (!this.getEntity(roomId)) throw new ResourceNotFoundError();

    db.query(`DELETE FROM share_links WHERE room_id = $roomId`).run({ $roomId: roomId });

    const id = crypto.randomUUID();
    const token = InviteAuthentication.shareLinkToken(id);
    db.query(
      `INSERT INTO share_links (id, token, room_id, created_by) VALUES ($id, $token, $roomId, $createdBy)`,
    ).run({
      $id: id,
      $token: hashInviteToken(token),
      $roomId: roomId,
      $createdBy: createdBy,
    });
    return `/s/${token}`;
  }

  static getJoinInfo(roomId: string) {
    const room = this.getEntity(roomId);
    if (!room) throw new ResourceNotFoundError();

    const players = db
      .query<PlayerModel.Entity, { $roomId: string }>(
        `SELECT * FROM player WHERE room_id = $roomId`,
      )
      .all({ $roomId: roomId });

    return {
      id: room.id,
      ownerId: room.owner_id,
      activeSceneId: room.active_scene_id,
      name: room.name,
      description: room.description,
      image: room.image,
      nextGameAt: room.next_game_at ? new Date(room.next_game_at) : undefined,
      players: players.map((p) => ({
        id: p.id,
        name: p.name,
        isPasswordProtected: p.password != null,
      })),
    };
  }
}
