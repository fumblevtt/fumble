import {
  applyMergePatch,
  isJsonObject,
  isRoomAdmin,
  RolePermission,
  type TreeEntry,
} from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  PayloadTooLargeError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { PermissionService } from '@server/modules/permission/service';
import { RoomModuleService } from '@server/modules/room-module/service';
import { createFileTree } from '@server/storage/file-tree';
import { validatePath } from '@server/utils/path';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type {
  CharacterCreateInput,
  CharacterData,
  CharacterDeleteInput,
  CharacterDTO,
  CharacterFile,
  CharacterRelocateInput,
  CharacterRenameInput,
  CharacterRestoreInput,
  CharacterTreeDTO,
  CharacterTreeEntry,
} from './model';

export const MAX_CHARACTER_FILE_BYTES = 256 * 1024;

export type CharacterTreeKey = { roomId: string; playerId: string };

type Row = { id: string; filePath: string; module_id: string | null };

const rootOf = ({ roomId, playerId }: CharacterTreeKey) =>
  STORAGE.getCharacterDir(roomId, playerId);
const toRelative = (key: CharacterTreeKey, file: string) =>
  `/${relative(rootOf(key), file).split(sep).join('/')}`;

const listRows = (key: CharacterTreeKey) =>
  db
    .query<Row, { $roomId: string; $playerId: string }>(
      `SELECT id, filePath, module_id FROM character
       WHERE room_id = $roomId AND player_id = $playerId`,
    )
    .all({ $roomId: key.roomId, $playerId: key.playerId });

const tree = createFileTree<CharacterTreeKey>({
  kind: 'character',
  extension: '.json',
  emptyContent: '',
  root: rootOf,
  // Character files may be deleted by hand.
  pruneRows: true,
  rows: {
    list: (key) =>
      listRows(key).map((row) => ({
        id: row.id,
        file: join(rootOf(key), ...validatePath(row.filePath)),
      })),
    insert: (key, { id, file }) => {
      db.query(
        `INSERT INTO character (id, room_id, player_id, filePath)
         VALUES ($id, $roomId, $playerId, $filePath)`,
      ).run({
        $id: id,
        $roomId: key.roomId,
        $playerId: key.playerId,
        $filePath: toRelative(key, file),
      });
    },
    relocate: (key, { id, file }) => {
      db.query(
        `UPDATE character SET player_id = $playerId, filePath = $filePath
         WHERE id = $id AND room_id = $roomId`,
      ).run({
        $playerId: key.playerId,
        $filePath: toRelative(key, file),
        $id: id,
        $roomId: key.roomId,
      });
    },
    delete: (key, ids) => {
      for (const id of ids) {
        db.query('DELETE FROM character WHERE id = $id AND room_id = $roomId').run({
          $id: id,
          $roomId: key.roomId,
        });
      }
    },
  },
});

export function serializeCharacter(file: CharacterFile): string {
  const serialized = JSON.stringify(file);
  if (new TextEncoder().encode(serialized).byteLength > MAX_CHARACTER_FILE_BYTES) {
    throw new PayloadTooLargeError('A character may hold at most 256 KB');
  }
  return serialized;
}

export function toFileName(name: string): string {
  return name
    .replace(/[/\\]/g, '-')
    .replace(/^[\s.]+/, '')
    .trim()
    .slice(0, 200);
}

function readCharacter(file: string): { module: string | null; data: CharacterData } {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (isJsonObject(parsed) && typeof parsed.module === 'string') {
      return { module: parsed.module, data: isJsonObject(parsed.data) ? parsed.data : {} };
    }
  } catch {
    // Falls through.
  }
  return { module: null, data: {} };
}

/** The row caches the file's module, so listing does not read every file. */
function moduleOf(key: CharacterTreeKey, row: Row): string | null {
  if (row.module_id !== null) return row.module_id;
  const { module } = readCharacter(join(rootOf(key), ...validatePath(row.filePath)));
  if (module !== null) {
    db.query('UPDATE character SET module_id = $moduleId WHERE id = $id').run({
      $moduleId: module,
      $id: row.id,
    });
  }
  return module;
}

const isAdmin = (roomId: string, userId: string) => isRoomAdmin(getCurrentRole({ userId, roomId }));

function playerExists(roomId: string, playerId: string): boolean {
  return getCurrentRole({ userId: playerId, roomId }) !== null;
}

function assertMayChange(roomId: string, actorId: string, playerIds: readonly string[]): void {
  if (!playerExists(roomId, actorId)) throw new UnauthorizedError();
  if (isAdmin(roomId, actorId)) {
    if (!playerIds.every((id) => playerExists(roomId, id))) {
      throw new ResourceNotFoundError('Player not found');
    }
    return;
  }
  if (playerIds.some((id) => id !== actorId)) {
    throw new ForbiddenError("Only gamemasters and assistants change other players' characters");
  }
  if (!PermissionService.can({ roomId, userId: actorId }, RolePermission.CreateCharacters)) {
    throw new ForbiddenError(`Not allowed: ${RolePermission.CreateCharacters}`);
  }
}

export abstract class CharacterService {
  static readonly tree = tree;

  static access(roomId: string, characterId: string, userId: string): CharacterTreeKey {
    const row = db
      .query<{ player_id: string }, { $id: string; $roomId: string }>(
        'SELECT player_id FROM character WHERE id = $id AND room_id = $roomId',
      )
      .get({ $id: characterId, $roomId: roomId });
    if (!row || !tree.findFileById({ roomId, playerId: row.player_id }, characterId)) {
      throw new ResourceNotFoundError('Character not found');
    }
    if (!playerExists(roomId, userId)) throw new UnauthorizedError();
    if (row.player_id !== userId && !isAdmin(roomId, userId)) throw new ForbiddenError();
    return { roomId, playerId: row.player_id };
  }

  static async listEntries(key: CharacterTreeKey): Promise<CharacterTreeEntry[]> {
    const entries = await tree.list(key);
    const rows = new Map(listRows(key).map((row) => [row.id, row]));
    const enabled = new Set(
      RoomModuleService.list(key.roomId)
        .filter((module) => module.enabled)
        .map((module) => module.moduleId),
    );
    return entries.map((entry) => {
      const row = entry.id ? rows.get(entry.id) : undefined;
      const moduleId = row ? moduleOf(key, row) : null;
      return {
        ...entry,
        moduleId,
        disabled: !entry.isFolder && (moduleId === null || !enabled.has(moduleId)),
      };
    });
  }

  static async listTrees(roomId: string, userId: string): Promise<CharacterTreeDTO[]> {
    const all = isAdmin(roomId, userId);
    const players = db
      .query<{ id: string; name: string }, { $roomId: string }>(
        `SELECT id, name FROM player WHERE room_id = $roomId ORDER BY created_at`,
      )
      .all({ $roomId: roomId })
      .filter((player) => all || player.id === userId);
    return Promise.all(
      players.map(async (player) => ({
        playerId: player.id,
        playerName: player.name,
        entries: await this.listEntries({ roomId, playerId: player.id }),
      })),
    );
  }

  static get(roomId: string, characterId: string, userId: string): CharacterDTO {
    const key = this.access(roomId, characterId, userId);
    const entry = tree.getEntryById(key, characterId);
    const { module, data } = readCharacter(tree.getFileById(key, characterId));
    return {
      id: characterId,
      playerId: key.playerId,
      name: entry.name,
      path: entry.path,
      moduleId: module,
      disabled: module === null || !RoomModuleService.isEnabled(roomId, module),
      data,
    };
  }

  static create(
    roomId: string,
    actorId: string,
    { playerId = actorId, moduleId, data, ...input }: CharacterCreateInput,
  ): { ownerId: string; entry: CharacterTreeEntry } {
    assertMayChange(roomId, actorId, [playerId]);
    const key = { roomId, playerId };
    const isFolder = input.isFolder ?? false;
    if (isFolder) {
      const entry = tree.create(key, { name: input.name, parentPath: input.parentPath, isFolder });
      return { ownerId: playerId, entry: { ...entry, moduleId: null, disabled: false } };
    }

    if (!moduleId || !data) throw new BadRequestError('A character needs a module and sheet data');
    if (!RoomModuleService.isEnabled(roomId, moduleId)) {
      throw new BadRequestError(`The module "${moduleId}" is not active in this room`);
    }
    const name = toFileName(input.name);
    if (!name) throw new BadRequestError('Name cannot be empty');
    const id = crypto.randomUUID();
    const entry = tree.create(key, {
      id,
      name: tree.freeName(key, name),
      parentPath: input.parentPath,
      content: serializeCharacter({ module: moduleId, data }),
    });
    db.query('UPDATE character SET module_id = $moduleId WHERE id = $id').run({
      $moduleId: moduleId,
      $id: id,
    });
    return { ownerId: playerId, entry: { ...entry, moduleId, disabled: false } };
  }

  static rename(
    roomId: string,
    actorId: string,
    { playerId = actorId, ...input }: CharacterRenameInput,
  ): { ownerId: string; entry: TreeEntry } {
    assertMayChange(roomId, actorId, [playerId]);
    if (input.path.endsWith('.json')) throw new BadRequestError('Rename a character on its sheet');
    return { ownerId: playerId, entry: tree.rename({ roomId, playerId }, input) };
  }

  static async copy(
    roomId: string,
    actorId: string,
    { fromPlayerId = actorId, toPlayerId = actorId, ...entry }: CharacterRelocateInput,
  ): Promise<{ ownerId: string; entry: TreeEntry }> {
    assertMayChange(roomId, actorId, [fromPlayerId, toPlayerId]);
    const to = { roomId, playerId: toPlayerId };
    return {
      ownerId: toPlayerId,
      entry: await tree.copy({ roomId, playerId: fromPlayerId }, entry, to),
    };
  }

  static move(
    roomId: string,
    actorId: string,
    { fromPlayerId = actorId, toPlayerId = actorId, ...entry }: CharacterRelocateInput,
  ): { ownerIds: string[]; entry: TreeEntry } {
    assertMayChange(roomId, actorId, [fromPlayerId, toPlayerId]);
    return {
      ownerIds: [...new Set([fromPlayerId, toPlayerId])],
      entry: tree.move({ roomId, playerId: fromPlayerId }, entry, { roomId, playerId: toPlayerId }),
    };
  }

  static async delete(
    roomId: string,
    actorId: string,
    { playerId = actorId, path, tabId }: CharacterDeleteInput,
  ): Promise<{ ownerId: string; trashId: string | null }> {
    assertMayChange(roomId, actorId, [playerId]);
    const key = { roomId, playerId };
    if (tabId) return { ownerId: playerId, trashId: tree.trash(key, { path }, tabId) };
    await tree.delete(key, { path });
    return { ownerId: playerId, trashId: null };
  }

  static restore(
    roomId: string,
    actorId: string,
    { playerId = actorId, trashId }: CharacterRestoreInput,
  ): { ownerId: string; entry: CharacterTreeEntry } {
    assertMayChange(roomId, actorId, [playerId]);
    const key = { roomId, playerId };
    const entry = tree.restore(key, trashId);
    const row = entry.id ? listRows(key).find((candidate) => candidate.id === entry.id) : undefined;
    const moduleId = row ? moduleOf(key, row) : null;
    const enabled = RoomModuleService.isEnabled(roomId, moduleId ?? '');
    return {
      ownerId: playerId,
      entry: { ...entry, moduleId, disabled: !entry.isFolder && (moduleId === null || !enabled) },
    };
  }

  static save(
    roomId: string,
    characterId: string,
    userId: string,
    { patch, name }: { patch: CharacterData; name?: string },
  ): { ownerId: string; renamed: boolean } {
    const key = this.access(roomId, characterId, userId);
    const current = readCharacter(tree.getFileById(key, characterId));
    if (current.module === null || !RoomModuleService.isEnabled(roomId, current.module)) {
      throw new ConflictError("The character's module is not active");
    }
    const data = applyMergePatch(current.data, patch);
    if (!isJsonObject(data)) throw new BadRequestError('Character data must be an object');
    const entry = tree.write(
      key,
      characterId,
      serializeCharacter({ module: current.module, data }),
    );

    const fileName = toFileName(name ?? '');
    if (!fileName || fileName === entry.name) return { ownerId: key.playerId, renamed: false };
    return {
      ownerId: key.playerId,
      renamed: tree.renameFile(key, characterId, fileName).name !== entry.name,
    };
  }
}
