import { treaty } from '@elysiajs/eden';
import {
  DEFAULT_TOKEN,
  Permission,
  tokenAppearance,
  tokenFileId,
  type LayeredElement,
  type TokenLibraryEntry,
} from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { SceneService } from '@server/modules/scene/service';
import { TokenLibrary } from '@server/storage/token-library';
import { _clearRoomStateForTesting, RoomStore } from '@server/store/rooms';
import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { TokensController } from './index';
import { TokenService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(TokensController));
let roomId: string;
let sceneId: string;
let ownerId: string;

const goblin = { ...DEFAULT_TOKEN, name: 'Goblin' };

function placed(entry: TokenLibraryEntry, id = 'goblin'): LayeredElement {
  if (!entry.id || !entry.token) throw new Error('Expected a library token');
  return {
    id,
    index: 'a0',
    type: 'image',
    fileId: tokenFileId(id),
    x: 10,
    y: 20,
    width: 100,
    height: 150,
    angle: 0.5,
    customData: {
      layerId: 'token',
      ownerId,
      token: {
        templateId: entry.id,
        appearance: tokenAppearance(entry.token),
      },
    },
  } as LayeredElement;
}

beforeEach(async () => {
  ({ roomId, sceneId, ownerId } = createRoomFixture(db));
  await copyTestSceneToStorage(roomId, sceneId, { elements: [], files: {} });
});

afterEach(() => {
  _clearRoomStateForTesting();
  db.run('DELETE FROM token');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

describe('room token library', () => {
  test('keeps stable references through folder moves and token renames; updates appearance, not placement', async () => {
    TokenService.create(roomId, { name: 'Creatures', isFolder: true });
    const entry = TokenService.create(roomId, {
      name: goblin.name,
      token: goblin,
      parentPath: '/Creatures',
    });
    const original = placed(entry);
    await RoomStore.loadScene({ roomId, sceneId });
    RoomStore.processElementAction(roomId, sceneId, ['create', original.id, original]);

    TokenService.move(roomId, { path: entry.path, parentPath: '/' });
    await TokenService.rename(roomId, { path: '/Goblin.token.json', name: 'Goblin scout' });
    const template = TokenLibrary.get(roomId, entry.id ?? '');
    await TokenService.update(roomId, entry.id ?? '', {
      ...template,
      ringColor: '#112233',
      ringWidth: 20,
      width: 3,
      height: 3,
      crop: { x: 0.2, y: 0.7, zoom: 2 },
    });

    const updated = RoomStore.getScene({ roomId, sceneId }).elements[original.id];
    expect(updated).toMatchObject({
      x: 10,
      y: 20,
      width: 100,
      height: 150,
      angle: 0.5,
      customData: {
        ownerId,
        layerId: 'token',
        token: {
          templateId: entry.id,
          appearance: {
            name: 'Goblin scout',
            ringColor: '#112233',
            ringWidth: 20,
            crop: { x: 0.2, y: 0.7, zoom: 2 },
          },
        },
      },
    });
    expect(updated?.customData.token?.appearance).not.toHaveProperty('width');
    expect((await TokenLibrary.list(roomId)).find((item) => item.id === entry.id)?.path).toBe(
      '/Goblin scout.token.json',
    );
  });

  test('detaches the latest appearance in saved unopened scenes when a folder is deleted', async () => {
    TokenService.create(roomId, { name: 'Creatures', isFolder: true });
    const entry = TokenService.create(roomId, {
      name: goblin.name,
      token: goblin,
      parentPath: '/Creatures',
    });
    const second = SceneService.create({ roomId, name: 'Cave' });
    if (!second.id) throw new Error('Missing scene id');
    const original = placed(entry);
    await copyTestSceneToStorage(roomId, sceneId, { elements: [original], files: {} });
    await copyTestSceneToStorage(roomId, second.id, {
      elements: [{ ...original, id: 'second' }],
      files: {},
    });
    await TokenService.update(roomId, entry.id ?? '', {
      ...goblin,
      name: 'Hobgoblin',
      ringColor: '#abcdef',
    });
    _clearRoomStateForTesting();

    await TokenService.remove(roomId, '/Creatures');
    expect(await TokenLibrary.list(roomId)).toEqual([]);
    _clearRoomStateForTesting();
    for (const id of [sceneId, second.id]) {
      const content = await RoomStore.getSceneContent({ roomId, sceneId: id });
      expect(content.elements[0]?.customData.token).toMatchObject({
        templateId: null,
        appearance: { name: 'Hobgoblin', ringColor: '#abcdef' },
      });
      expect(content.elements[0]).toMatchObject({ x: 10, y: 20, width: 100, height: 150 });
      const saved = readFileSync(SceneService.getFilePathById({ roomId, sceneId: id }), 'utf8');
      expect(saved).toContain('"templateId": null');
    }
  });

  test('migrates only placed avatar tokens and freezes their portrait, color and name', async () => {
    const avatarPath = STORAGE.getAvatarPath(roomId, 'legacy.png');
    mkdirSync(dirname(avatarPath), { recursive: true });
    const image = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
      'base64',
    );
    writeFileSync(avatarPath, image);
    db.query('UPDATE player SET avatar = ?, alias = ?, color = ? WHERE id = ?').run(
      'legacy.png',
      'Hero',
      '#123456',
      ownerId,
    );
    const legacy = {
      ...placed(TokenService.create(roomId, { name: 'Unused', token: goblin })),
      fileId: `token:${ownerId}`,
      customData: { ownerId, layerId: 'token' },
    };
    await copyTestSceneToStorage(roomId, sceneId, { elements: [legacy], files: {} });
    const first = await RoomStore.getSceneContent({ roomId, sceneId });
    const migrated = first.elements[0]?.customData.token;
    expect(migrated?.appearance).toMatchObject({
      name: 'Hero',
      ringColor: '#123456',
      image: `data:image/png;base64,${image.toString('base64')}`,
    });
    db.query('UPDATE player SET avatar = NULL, alias = ?, color = ? WHERE id = ?').run(
      'Changed',
      '#ffffff',
      ownerId,
    );
    _clearRoomStateForTesting();
    const second = await RoomStore.getSceneContent({ roomId, sceneId });
    expect(second.elements[0]?.customData.token).toEqual(migrated);
    expect((await TokenLibrary.list(roomId)).filter((entry) => entry.name === 'Hero')).toHaveLength(
      1,
    );
  });

  test('migrates avatar tokens of players whose portrait is missing without a portrait', async () => {
    const playerId = crypto.randomUUID();
    db.query(
      'INSERT INTO player (id, room_id, name, permission, avatar) VALUES (?, ?, ?, ?, ?)',
    ).run(playerId, roomId, 'Goblin', Permission.Player, 'gone.png');
    TokenService.create(roomId, { name: 'goblin', token: goblin });
    const legacy = {
      ...placed(TokenService.create(roomId, { name: 'Unused', token: goblin })),
      fileId: `token:${playerId}`,
      customData: { ownerId: playerId, layerId: 'token' },
    };
    await copyTestSceneToStorage(roomId, sceneId, { elements: [legacy], files: {} });

    const content = await RoomStore.getSceneContent({ roomId, sceneId });
    expect(content.elements[0]?.customData.token?.appearance).toMatchObject({
      name: 'Goblin copy',
      image: null,
    });
    const template = TokenLibrary.get(roomId, `legacy-${playerId}`);
    expect(template).toMatchObject({ playerId, image: null });
  });

  test('detaches tokens whose template file was deleted outside the app', async () => {
    const entry = TokenService.create(roomId, { name: goblin.name, token: goblin });
    const original = placed(entry);
    await copyTestSceneToStorage(roomId, sceneId, { elements: [original], files: {} });
    rmSync(TokenLibrary.tree.getFileById(roomId, entry.id ?? ''));

    const content = await RoomStore.getSceneContent({ roomId, sceneId });
    expect(content.elements[0]?.customData.token).toEqual({
      templateId: null,
      appearance: tokenAppearance(goblin),
    });
    expect(TokenLibrary.find(roomId, entry.id ?? '')).toBeNull();
    expect(await TokenService.list(roomId)).toEqual([]);
  });

  test('treats a template file with invalid content as missing', async () => {
    const entry = TokenService.create(roomId, { name: goblin.name, token: goblin });
    writeFileSync(TokenLibrary.tree.getFileById(roomId, entry.id ?? ''), '{"ringWidth": "wide"}');
    expect(TokenLibrary.find(roomId, entry.id ?? '')).toBeNull();
    expect(() => TokenLibrary.get(roomId, entry.id ?? '')).toThrow();
    expect((await TokenLibrary.list(roomId))[0]?.token).toBeNull();
  });

  test("a player's token follows their name and color, also where it is placed", async () => {
    const playerId = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, 'Ranger', 'Player')`,
    ).run(playerId, roomId);
    const entry = TokenService.create(roomId, {
      name: 'Old name',
      token: { ...DEFAULT_TOKEN, name: 'Old name', ringWidth: 16, playerId },
    });
    expect(entry.token).toMatchObject({ name: 'Ranger', ringWidth: 16, playerId });
    await RoomStore.loadScene({ roomId, sceneId });
    const token = placed(entry);
    RoomStore.processElementAction(roomId, sceneId, ['create', token.id, token]);

    db.query(`UPDATE player SET alias = 'Ari', color = '#112233' WHERE id = ?`).run(playerId);
    await TokenService.playerChanged(roomId);

    expect(TokenLibrary.get(roomId, entry.id ?? '')).toMatchObject({
      name: 'Ari',
      ringColor: '#112233',
      ringWidth: 16,
    });
    expect(RoomStore.getScene({ roomId, sceneId }).elements[token.id]).toMatchObject({
      customData: { token: { appearance: { name: 'Ari', ringColor: '#112233' } } },
    });
  });

  test('rejects invalid colors and disguised non-image uploads', () => {
    expect(() =>
      TokenService.create(roomId, { name: 'Bad', token: { ...goblin, ringColor: 'not-a-color' } }),
    ).toThrow();
    expect(() =>
      TokenService.create(roomId, {
        name: 'Bad',
        token: { ...goblin, image: 'data:image/png;base64,PHN2Zy8+' },
      }),
    ).toThrow();
  });
});

describe('token library access', () => {
  test('allows gamemasters and assistants, but rejects players, viewers and other rooms', async () => {
    for (const permission of [
      Permission.Gamemaster,
      Permission.Assistant,
      Permission.Player,
      Permission.Viewer,
    ]) {
      const userId = crypto.randomUUID();
      db.query('INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)').run(
        userId,
        roomId,
        permission,
        permission,
      );
      const jwt = await PlayerAuthentication.signAccessToken({
        userId,
        roomId,
        name: permission,
        role: permission,
      });
      const headers = { cookie: playerCookie(jwt) };
      const endpoint = api.rooms({ id: roomId }).tokens;
      const expected =
        permission === Permission.Gamemaster || permission === Permission.Assistant ? 200 : 403;
      expect((await endpoint.get({ headers })).status).toBe(expected);
      expect(
        (
          await endpoint.post(
            { name: permission, token: { ...goblin, name: permission } },
            { headers },
          )
        ).status,
      ).toBe(expected);
      expect((await api.rooms({ id: crypto.randomUUID() }).tokens.get({ headers })).status).toBe(
        401,
      );
    }
    expect((await api.rooms({ id: roomId }).tokens.get()).status).toBe(401);
  });
});
