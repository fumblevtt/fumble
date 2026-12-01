import { treaty } from '@elysiajs/eden';
import { DEFAULT_TOKEN, Permission, TOKEN_TYPE, type TokenLibraryEntry } from '@fumblevtt/shared';
import { asElementId, type ElementRecord } from '@drawback/core';
import { PlayerAuthentication } from '@server/auth/player';
import { SceneHosts } from '@server/board/scene-host';
import { TokenLibrary } from '@server/storage/token-library';
import { Trash } from '@server/storage/trash';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import {
  boardElement,
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { TokensController } from './index';
import { TokenService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(TokensController));
let roomId: string;
let sceneId: string;
let ownerId: string;
let headers: { cookie: string };

const goblin = {
  ...DEFAULT_TOKEN,
  name: 'Goblin',
  ringColor: '#112233',
  ringWidth: 12,
  width: 2,
  height: 3,
};

const tokens = () => api.rooms({ id: roomId }).tokens;

function placed(entry: TokenLibraryEntry): ElementRecord {
  if (!entry.id || !entry.token) throw new Error('Expected a library token');
  const { name, crop, ringColor, ringWidth } = entry.token;
  return boardElement('goblin', {
    type: TOKEN_TYPE,
    x: 10,
    y: 20,
    w: 100,
    h: 150,
    owner: ownerId,
    props: { templateId: entry.id, appearance: { name, crop, ringColor, ringWidth } },
  });
}

const placedToken = async () =>
  (await SceneHosts.load(roomId, sceneId)).editor.elements.get(asElementId('goblin'));

beforeEach(async () => {
  ({ roomId, sceneId, ownerId } = createRoomFixture(db));
  await copyTestSceneToStorage(roomId, sceneId);
  headers = {
    cookie: playerCookie(
      await PlayerAuthentication.signAccessToken({
        userId: ownerId,
        roomId,
        name: 'GM',
        role: Permission.Gamemaster,
      }),
    ),
  };
});

afterEach(() => {
  Trash.clearForTesting();
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  db.run('DELETE FROM token');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

describe('token copy', () => {
  test('copies tokens and folders with new ids and identical metadata', async () => {
    TokenService.create(roomId, { name: 'Creatures', isFolder: true });
    const entry = TokenService.create(roomId, {
      name: 'Goblin',
      token: goblin,
      parentPath: '/Creatures',
    });
    TokenService.create(roomId, { name: 'Target', isFolder: true });

    const { data } = await tokens().copy.post(
      { path: '/Creatures', parentPath: '/Target' },
      { headers },
    );
    expect(data?.path).toBe('/Target/Creatures');
    const copy = (await TokenLibrary.list(roomId)).find(
      (item) => item.path === '/Target/Creatures/Goblin.token.json',
    );
    expect(copy?.id).toBeTruthy();
    expect(copy?.id).not.toBe(entry.id);
    expect(copy?.token).toEqual(entry.token);
    expect(TokenLibrary.get(roomId, entry.id ?? '')).toEqual(goblin);
  });

  test('names a copy next to its original and detaches the player link', async () => {
    const playerId = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, 'Ranger', 'Player')`,
    ).run(playerId, roomId);
    const entry = TokenService.create(roomId, {
      name: 'Ranger',
      token: { ...goblin, name: 'Ranger', playerId },
    });

    const { data } = await tokens().copy.post({ path: entry.path, parentPath: '/' }, { headers });
    expect(data?.path).toBe('/Ranger copy.token.json');
    expect(data?.token?.playerId).toBeNull();
    expect(TokenLibrary.get(roomId, entry.id ?? '').playerId).toBe(playerId);
  });
});

describe('token trash', () => {
  test('moves a token to the trash and restores it with the same id', async () => {
    const entry = TokenService.create(roomId, { name: 'Goblin', token: goblin });
    const { data } = await tokens().delete({ path: entry.path, tabId: 'tab' }, { headers });
    expect(data?.trashId).toBeTruthy();
    expect(await TokenLibrary.list(roomId)).toEqual([]);
    expect(TokenLibrary.find(roomId, entry.id ?? '')).toBeNull();

    const restored = await tokens().restore.post({ trashId: data?.trashId ?? '' }, { headers });
    expect(restored.data).toMatchObject({ id: entry.id, path: entry.path, token: goblin });
    expect((await TokenLibrary.list(roomId)).map((item) => item.id)).toEqual([entry.id]);
  });

  test('deletes permanently without a tab id', async () => {
    const entry = TokenService.create(roomId, { name: 'Goblin', token: goblin });
    const { data } = await tokens().delete({ path: entry.path }, { headers });
    expect(data?.trashId).toBeNull();
    expect(await TokenLibrary.list(roomId)).toEqual([]);
  });

  test('placed tokens stay linked while trashed and are unlinked only when purged', async () => {
    const entry = TokenService.create(roomId, { name: 'Goblin', token: goblin });
    await copyTestSceneToStorage(roomId, sceneId, [placed(entry)]);
    const { data } = await tokens().delete({ path: entry.path, tabId: 'tab' }, { headers });

    SceneHosts._clearForTesting();
    expect((await placedToken())?.props).toMatchObject({
      templateId: entry.id,
      appearance: { name: 'Goblin', ringColor: '#112233' },
    });

    await tokens().restore.post({ trashId: data?.trashId ?? '' }, { headers });
    SceneHosts._clearForTesting();
    expect((await placedToken())?.props).toMatchObject({ templateId: entry.id });

    const second = await tokens().delete({ path: entry.path, tabId: 'tab' }, { headers });
    expect(second.data?.trashId).toBeTruthy();
    await Trash.purgeOwner('tab');
    SceneHosts._clearForTesting();
    expect((await placedToken())?.props).toMatchObject({
      templateId: null,
      appearance: { name: 'Goblin', ringColor: '#112233' },
    });
    expect(TokenLibrary.isTrashed(roomId, entry.id ?? '')).toBe(false);
  });
});
