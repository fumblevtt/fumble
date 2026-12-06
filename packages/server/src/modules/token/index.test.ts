import { treaty } from '@elysiajs/eden';
import { DEFAULT_TOKEN, Permission, TOKEN_TYPE, type TokenLibraryEntry } from '@fumblevtt/shared';
import { asElementId, CHANGE_SET_FORMAT, type ElementRecord } from '@drawback/core';
import { PlayerAuthentication } from '@server/auth/player';
import { SceneService } from '@server/modules/scene/service';
import { TokenLibrary } from '@server/storage/token-library';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import {
  boardElement,
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { SceneHosts } from '@server/board/scene-host';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { TokensController } from './index';
import { TokenService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(TokensController));
let roomId: string;
let sceneId: string;
let ownerId: string;

const goblin = { ...DEFAULT_TOKEN, name: 'Goblin' };

function placed(entry: TokenLibraryEntry, id = 'goblin'): ElementRecord {
  if (!entry.id || !entry.token) throw new Error('Expected a library token');
  const { name, crop, ringColor, ringWidth } = entry.token;
  return boardElement(id, {
    type: TOKEN_TYPE,
    x: 10,
    y: 20,
    w: 100,
    h: 150,
    owner: ownerId,
    props: { templateId: entry.id, appearance: { name, crop, ringColor, ringWidth } },
  });
}

const tokenIn = async (scene: string, id = 'goblin') =>
  (await SceneHosts.load(roomId, scene)).editor.elements.get(asElementId(id));

async function place(token: ElementRecord) {
  const host = await SceneHosts.load(roomId, sceneId);
  host.editor.sync.applyChanges({
    format: CHANGE_SET_FORMAT,
    formatVersion: 1,
    id: crypto.randomUUID(),
    origin: { kind: 'remote' },
    ops: [{ op: 'put', record: token }],
  });
}

beforeEach(async () => {
  ({ roomId, sceneId, ownerId } = createRoomFixture(db));
  await copyTestSceneToStorage(roomId, sceneId);
});

afterEach(() => {
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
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
    await place(original);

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

    const updated = await tokenIn(sceneId);
    expect(updated).toMatchObject({
      x: 10,
      y: 20,
      w: 100,
      h: 150,
      layerId: 'token',
      data: { 'fumble.owner': ownerId },
      props: {
        templateId: entry.id,
        appearance: {
          name: 'Goblin scout',
          ringColor: '#112233',
          ringWidth: 20,
          crop: { x: 0.2, y: 0.7, zoom: 2 },
        },
      },
    });
    expect(updated?.props).not.toHaveProperty('appearance.width');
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
    await copyTestSceneToStorage(roomId, sceneId, [original]);
    await copyTestSceneToStorage(roomId, second.id, [{ ...original, id: asElementId('second') }]);
    await TokenService.update(roomId, entry.id ?? '', {
      ...goblin,
      name: 'Hobgoblin',
      ringColor: '#abcdef',
    });
    _clearRoomStateForTesting();
    SceneHosts._clearForTesting();

    await TokenService.remove(roomId, '/Creatures');
    expect(await TokenLibrary.list(roomId)).toEqual([]);
    _clearRoomStateForTesting();
    SceneHosts._clearForTesting();
    for (const [id, elementId] of [
      [sceneId, 'goblin'],
      [second.id, 'second'],
    ] as const) {
      expect(await tokenIn(id, elementId)).toMatchObject({
        x: 10,
        y: 20,
        w: 100,
        h: 150,
        props: { templateId: null, appearance: { name: 'Hobgoblin', ringColor: '#abcdef' } },
      });
      const saved = readFileSync(SceneService.getFilePathById({ roomId, sceneId: id }), 'utf8');
      expect(saved).toContain('"templateId": null');
    }
  });

  test('detaches tokens whose template file was deleted outside the app', async () => {
    const entry = TokenService.create(roomId, { name: goblin.name, token: goblin });
    const original = placed(entry);
    await copyTestSceneToStorage(roomId, sceneId, [original]);
    rmSync(TokenLibrary.tree.getFileById(roomId, entry.id ?? ''));

    const { name, crop, ringColor, ringWidth } = goblin;
    expect((await tokenIn(sceneId))?.props).toEqual({
      templateId: null,
      appearance: { name, crop, ringColor, ringWidth },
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
    await place(placed(entry));

    db.query(`UPDATE player SET alias = 'Ari', color = '#112233' WHERE id = ?`).run(playerId);
    await TokenService.playerChanged(roomId);

    expect(TokenLibrary.get(roomId, entry.id ?? '')).toMatchObject({
      name: 'Ari',
      ringColor: '#112233',
      ringWidth: 16,
    });
    expect(await tokenIn(sceneId)).toMatchObject({
      props: { appearance: { name: 'Ari', ringColor: '#112233' } },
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
