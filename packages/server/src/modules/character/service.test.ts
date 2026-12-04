import { afterEach, describe, expect, test } from 'bun:test';
import { Permission, RolePermission } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  PayloadTooLargeError,
  ResourceNotFoundError,
} from '@server/exceptions';
import { PermissionService } from '@server/modules/permission/service';
import { cleanupTestStorage, createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Trash } from '@server/storage/trash';
import { canSeeLink } from '@server/board/links';
import { CharacterService, MAX_CHARACTER_FILE_BYTES, serializeCharacter } from './service';

const db = getTestDatabase();
const MODULE = 'delta-green';

afterEach(() => {
  Trash.clearForTesting();
  cleanupTestStorage();
  for (const table of ['character', 'room_module', 'role_permission', 'player', 'account_room']) {
    db.run(`DELETE FROM ${table}`);
  }
  db.run('PRAGMA defer_foreign_keys = ON');
  PermissionService.clearCache();
});

function addPlayer(roomId: string, name: string, permission = Permission.Player): string {
  const id = crypto.randomUUID();
  db.query('INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)').run(
    id,
    roomId,
    name,
    permission,
  );
  return id;
}

function installModule(roomId: string, moduleId = MODULE) {
  db.query(
    `INSERT INTO room_module (install_id, room_id, module_id, source, manifest) VALUES (?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    roomId,
    moduleId,
    'https://github.com/owner/repo',
    JSON.stringify({ id: moduleId, title: 'Sheet', version: '1.0.0', esmodule: 'index.js' }),
  );
}

function setup() {
  const { roomId, ownerId } = createRoomFixture(db);
  installModule(roomId);
  const playerId = addPlayer(roomId, 'Player');
  const { entry } = CharacterService.create(roomId, playerId, {
    name: 'Agent Smith',
    moduleId: MODULE,
    data: { hp: 10 },
  });
  if (!entry.id) throw new Error('Expected a character id');
  return { roomId, gamemasterId: ownerId, playerId, id: entry.id };
}

const charactersOf = async (roomId: string, viewerId: string, playerId = viewerId) =>
  (await CharacterService.listTrees(roomId, viewerId))
    .find((tree) => tree.playerId === playerId)
    ?.entries.filter((entry) => !entry.isFolder) ?? [];

describe('CharacterService', () => {
  test('stores a character with its module in <room>/characters/<player>/<name>.json', () => {
    const { roomId, playerId, id } = setup();
    const file = join(STORAGE.getCharacterDir(roomId, playerId), 'Agent Smith.json');
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ module: MODULE, data: { hp: 10 } });
    expect(CharacterService.get(roomId, id, playerId)).toMatchObject({
      name: 'Agent Smith',
      path: '/Agent Smith.json',
      moduleId: MODULE,
      disabled: false,
      data: { hp: 10 },
    });
  });

  test('needs an installed module, and gives taken names a free one', () => {
    const { roomId, playerId } = setup();
    const input = { name: 'Agent Smith', data: {} };
    expect(() => CharacterService.create(roomId, playerId, input)).toThrow(BadRequestError);
    expect(() =>
      CharacterService.create(roomId, playerId, { ...input, moduleId: 'missing' }),
    ).toThrow(BadRequestError);
    expect(
      CharacterService.create(roomId, playerId, { ...input, moduleId: MODULE }).entry.name,
    ).toBe('Agent Smith copy');
  });

  test('applies merge patches and renames the file to the name on the sheet', () => {
    const { roomId, playerId, id } = setup();
    CharacterService.save(roomId, id, playerId, { patch: { stats: { STR: 12 }, notes: 'a' } });
    const saved = CharacterService.save(roomId, id, playerId, {
      patch: { stats: { CON: 9 }, notes: null },
      name: 'Smith, John A.',
    });
    expect(saved).toEqual({ ownerId: playerId, renamed: true });
    expect(CharacterService.get(roomId, id, playerId)).toMatchObject({
      name: 'Smith, John A.',
      data: { hp: 10, stats: { STR: 12, CON: 9 } },
    });
  });

  test('disables the characters of a removed module until it is installed again', async () => {
    const { roomId, playerId, id } = setup();
    db.run('DELETE FROM room_module');

    expect((await charactersOf(roomId, playerId))[0]).toMatchObject({
      moduleId: MODULE,
      disabled: true,
    });
    expect(CharacterService.get(roomId, id, playerId).disabled).toBe(true);
    expect(() => CharacterService.save(roomId, id, playerId, { patch: { hp: 1 } })).toThrow(
      ConflictError,
    );

    installModule(roomId);
    expect((await charactersOf(roomId, playerId))[0]?.disabled).toBe(false);
  });

  test('disables the characters of a disabled module', async () => {
    const { roomId, playerId, id } = setup();
    db.run('UPDATE room_module SET enabled = 0');
    expect((await charactersOf(roomId, playerId))[0]?.disabled).toBe(true);
    expect(CharacterService.get(roomId, id, playerId).disabled).toBe(true);
  });

  test('finds the module of a file whose row is new, e.g. after a copy', async () => {
    const { roomId, playerId } = setup();
    await CharacterService.copy(roomId, playerId, { path: '/Agent Smith.json', parentPath: '/' });
    const characters = await charactersOf(roomId, playerId);
    expect(characters.map((entry) => entry.moduleId)).toEqual([MODULE, MODULE]);
    expect(new Set(characters.map((entry) => entry.id)).size).toBe(2);
  });

  test('gamemasters and assistants see and change every tree; players only their own', async () => {
    const { roomId, gamemasterId, playerId, id } = setup();
    const otherId = addPlayer(roomId, 'Other');
    const assistantId = addPlayer(roomId, 'Assistant', Permission.Assistant);
    const path = { path: '/Agent Smith.json', parentPath: '/' };

    expect((await CharacterService.listTrees(roomId, playerId)).map((t) => t.playerId)).toEqual([
      playerId,
    ]);
    expect(await CharacterService.listTrees(roomId, assistantId)).toHaveLength(4);
    expect(() => CharacterService.get(roomId, id, otherId)).toThrow(ForbiddenError);
    expect(() => CharacterService.move(roomId, playerId, { ...path, toPlayerId: otherId })).toThrow(
      ForbiddenError,
    );
    expect(() =>
      CharacterService.move(roomId, gamemasterId, { ...path, fromPlayerId: 'missing' }),
    ).toThrow(ResourceNotFoundError);

    const moved = CharacterService.move(roomId, assistantId, {
      ...path,
      fromPlayerId: playerId,
      toPlayerId: otherId,
    });
    expect(moved.ownerIds).toEqual([playerId, otherId]);
    expect(moved.entry).toMatchObject({ id, path: '/Agent Smith.json' });
    expect(CharacterService.get(roomId, id, otherId).playerId).toBe(otherId);
    expect(existsSync(join(STORAGE.getCharacterDir(roomId, otherId), 'Agent Smith.json'))).toBe(
      true,
    );
  });

  test('changing the own tree needs the createCharacters permission', async () => {
    const { roomId, gamemasterId } = setup();
    const viewerId = addPlayer(roomId, 'Viewer', Permission.Viewer);
    expect(
      PermissionService.can({ roomId, userId: viewerId }, RolePermission.CreateCharacters),
    ).toBe(false);
    expect(() =>
      CharacterService.create(roomId, viewerId, { name: 'X', moduleId: MODULE, data: {} }),
    ).toThrow(ForbiddenError);
    expect(() =>
      CharacterService.create(roomId, viewerId, { name: 'Folder', isFolder: true }),
    ).toThrow(ForbiddenError);

    CharacterService.create(roomId, gamemasterId, {
      playerId: viewerId,
      name: 'Folder',
      isFolder: true,
    });
    const { entry } = CharacterService.create(roomId, gamemasterId, {
      playerId: viewerId,
      name: 'Agent',
      moduleId: MODULE,
      data: {},
    });
    const id = entry.id ?? '';
    const path = { path: entry.path, parentPath: '/Folder' };
    expect(() => CharacterService.move(roomId, viewerId, path)).toThrow(ForbiddenError);
    await expect(CharacterService.copy(roomId, viewerId, path)).rejects.toThrow(ForbiddenError);
    expect(() =>
      CharacterService.rename(roomId, viewerId, { path: '/Folder', name: 'Other' }),
    ).toThrow(ForbiddenError);
    await expect(CharacterService.delete(roomId, viewerId, { path: entry.path })).rejects.toThrow(
      ForbiddenError,
    );

    expect(CharacterService.get(roomId, id, viewerId).name).toBe('Agent');
    expect(CharacterService.save(roomId, id, viewerId, { patch: { hp: 3 } }).renamed).toBe(false);
  });

  test('refuses characters over the size limit', () => {
    expect(() =>
      serializeCharacter({ module: MODULE, data: { text: 'x'.repeat(MAX_CHARACTER_FILE_BYTES) } }),
    ).toThrow(PayloadTooLargeError);
  });
});

describe('CharacterService trash', () => {
  const asPlayer = (userId: string) => ({ userId, role: Permission.Player, canDraw: true });
  const path = '/Agent Smith.json';

  test('hides a deleted character and restores it with the same id and data', async () => {
    const { roomId, playerId, id } = setup();
    const { trashId } = await CharacterService.delete(roomId, playerId, { path, tabId: 'tab' });
    expect(trashId).toBeString();
    expect(await charactersOf(roomId, playerId)).toEqual([]);

    const { entry } = CharacterService.restore(roomId, playerId, { trashId: trashId ?? '' });
    expect(entry).toMatchObject({ id, path, moduleId: MODULE, disabled: false });
    expect(CharacterService.get(roomId, id, playerId).data).toEqual({ hp: 10 });
    expect((await charactersOf(roomId, playerId)).map((character) => character.id)).toEqual([id]);
  });

  test('treats a trashed character as missing for sheets, saves and links', async () => {
    const { roomId, gamemasterId, playerId, id } = setup();
    const link = `fumble://character/${id}`;
    expect(canSeeLink(link, roomId, asPlayer(playerId))).toBe(true);

    const { trashId } = await CharacterService.delete(roomId, playerId, { path, tabId: 'tab' });
    expect(() => CharacterService.get(roomId, id, playerId)).toThrow(ResourceNotFoundError);
    expect(() => CharacterService.get(roomId, id, gamemasterId)).toThrow(ResourceNotFoundError);
    expect(() => CharacterService.save(roomId, id, playerId, { patch: { hp: 1 } })).toThrow(
      ResourceNotFoundError,
    );
    expect(canSeeLink(link, roomId, asPlayer(playerId))).toBe(false);

    CharacterService.restore(roomId, playerId, { trashId: trashId ?? '' });
    expect(canSeeLink(link, roomId, asPlayer(playerId))).toBe(true);
  });

  test('keeps the row while trashed and removes it when the trash is purged', async () => {
    const { roomId, playerId, id } = setup();
    const { trashId } = await CharacterService.delete(roomId, playerId, { path, tabId: 'tab' });
    const rows = () => db.query('SELECT id FROM character WHERE id = ?').all(id).length;
    expect(rows()).toBe(1);

    await Trash.purgeOwner('tab');
    expect(rows()).toBe(0);
    expect(() => CharacterService.restore(roomId, playerId, { trashId: trashId ?? '' })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('restores a folder with its characters and uses a copy name when the path is taken', async () => {
    const { roomId, playerId, id } = setup();
    CharacterService.create(roomId, playerId, { name: 'Team', isFolder: true });
    CharacterService.move(roomId, playerId, { path, parentPath: '/Team' });
    const { trashId } = await CharacterService.delete(roomId, playerId, {
      path: '/Team',
      tabId: 'tab',
    });
    CharacterService.create(roomId, playerId, { name: 'Team', isFolder: true });

    const { entry } = CharacterService.restore(roomId, playerId, { trashId: trashId ?? '' });
    expect(entry.path).toBe('/Team copy');
    expect(CharacterService.get(roomId, id, playerId).path).toBe('/Team copy/Agent Smith.json');
  });

  test('deletes permanently without a tab id', async () => {
    const { roomId, playerId, id } = setup();
    const result = await CharacterService.delete(roomId, playerId, { path });
    expect(result.trashId).toBeNull();
    expect(db.query('SELECT id FROM character WHERE id = ?').all(id)).toHaveLength(0);
  });

  test('only the owner or a gamemaster restores', async () => {
    const { roomId, gamemasterId, playerId } = setup();
    const otherId = addPlayer(roomId, 'Other');
    const { trashId } = await CharacterService.delete(roomId, playerId, { path, tabId: 'tab' });
    expect(() => CharacterService.restore(roomId, otherId, { trashId: trashId ?? '' })).toThrow(
      ResourceNotFoundError,
    );
    expect(() =>
      CharacterService.restore(roomId, otherId, { trashId: trashId ?? '', playerId }),
    ).toThrow(ForbiddenError);
    expect(
      CharacterService.restore(roomId, gamemasterId, { trashId: trashId ?? '', playerId }).entry
        .path,
    ).toBe(path);
  });
});
