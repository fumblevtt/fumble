import { treaty } from '@elysiajs/eden';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { BadRequestError } from '@server/exceptions';
import { RoomStore, _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  waitFor,
  playerCookie,
  cookieAuth,
} from '@server/test/helpers';
import type { TestSocketServer } from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import Elysia from 'elysia';
import { io as ioClient } from 'socket.io-client';
import { RoomsController } from '../room';
import { RoomService } from '../room/service';
import { ScenesController } from './index';
import { SceneService } from './service';

const db = getTestDatabase();
const tree = SceneService.tree;

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

afterEach(() => {
  cleanupTestStorage();
  _clearRoomStateForTesting();
});

const app = new Elysia().use(ScenesController).use(RoomsController);
const api = treaty(app);

const rowOf = (sceneId: string) =>
  db
    .query<{ name: string; filePath: string }, [string]>(
      `SELECT name, filePath FROM scene WHERE id = ?`,
    )
    .get(sceneId);

const sceneFile = (roomId: string, ...segments: string[]) =>
  STORAGE.resolve(roomId, 'scenes', ...segments);

describe('SceneService', () => {
  let roomId: string;
  /** The room's active scene, 'Default Scene' in the root; its row has the older folder-only path. */
  let defaultSceneId: string;
  const paths = async () => (await tree.list(roomId)).map((entry) => entry.path).toSorted();

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    defaultSceneId = fixture.sceneId;
    await copyTestSceneToStorage(roomId, defaultSceneId);
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('tree', () => {
    test('lists scenes with their ids, and folders', async () => {
      tree.create(roomId, { name: 'Dungeon', isFolder: true });
      const scene = tree.create(roomId, { name: 'Level 1', parentPath: '/Dungeon' });

      const entries = await tree.list(roomId);
      expect(entries.find((entry) => entry.path === '/Default Scene.excalidraw')).toMatchObject({
        id: defaultSceneId,
        name: 'Default Scene',
        isFolder: false,
      });
      expect(entries.find((entry) => entry.path === '/Dungeon')).toMatchObject({
        id: null,
        isFolder: true,
      });
      expect(scene).toMatchObject({
        path: '/Dungeon/Level 1.excalidraw',
        parentPath: '/Dungeon',
        name: 'Level 1',
      });
      expect(rowOf(scene.id!)).toEqual({
        name: 'Level 1',
        filePath: '/Dungeon/Level 1.excalidraw',
      });
    });

    test('creates scenes as empty Excalidraw files, under a given id', async () => {
      const sceneId = crypto.randomUUID();
      SceneService.create({ roomId, sceneId, name: 'First' });

      expect(await Bun.file(sceneFile(roomId, 'First.excalidraw')).text()).toBe('{}');
      expect(SceneService.getById({ roomId, sceneId }).name).toBe('First');
      expect(() => tree.create(roomId, { name: 'first' })).toThrow(BadRequestError);
    });

    test('renames and moves scenes and folders, keeping the ids of the scenes', async () => {
      tree.create(roomId, { name: 'Old Folder', isFolder: true });
      const inner = tree.create(roomId, { name: 'Inner', parentPath: '/Old Folder' });

      tree.rename(roomId, { path: '/Old Folder', name: 'New Folder' });
      expect(rowOf(inner.id!)?.filePath).toBe('/New Folder/Inner.excalidraw');

      const renamed = tree.rename(roomId, { path: '/New Folder/Inner.excalidraw', name: 'Outer' });
      expect(renamed).toMatchObject({ id: inner.id, path: '/New Folder/Outer.excalidraw' });
      expect(rowOf(inner.id!)).toEqual({ name: 'Outer', filePath: '/New Folder/Outer.excalidraw' });

      const moved = tree.move(roomId, { path: '/New Folder/Outer.excalidraw', parentPath: '/' });
      expect(moved).toMatchObject({ id: inner.id, path: '/Outer.excalidraw' });
      expect(await paths()).toEqual([
        '/Default Scene.excalidraw',
        '/New Folder',
        '/Outer.excalidraw',
      ]);
    });

    test('gives rows with the older folder-only path the full path when the scene moves', async () => {
      expect(rowOf(defaultSceneId)?.filePath).toBe('/');
      tree.create(roomId, { name: 'Archive', isFolder: true });

      tree.move(roomId, { path: '/Default Scene.excalidraw', parentPath: '/Archive' });

      expect(rowOf(defaultSceneId)).toEqual({
        name: 'Default Scene',
        filePath: '/Archive/Default Scene.excalidraw',
      });
      const content = await SceneService.getContentById({ roomId, sceneId: defaultSceneId });
      expect(content.elements).toBeArrayOfSize(3);
    });

    test('copies scenes as "copy" when the name is taken, with the changes not saved yet', async () => {
      const scene = await RoomStore.loadScene({ roomId, sceneId: defaultSceneId });
      const unsaved = { ...Object.values(scene.elements)[0]!, id: 'unsaved' };
      RoomStore.processElementAction(roomId, defaultSceneId, ['create', 'unsaved', unsaved]);

      const copy = await tree.copy(roomId, { path: '/Default Scene.excalidraw', parentPath: '/' });
      await tree.copy(roomId, { path: '/Default Scene.excalidraw', parentPath: '/' });

      expect(copy).toMatchObject({ name: 'Default Scene copy' });
      expect(copy.id).not.toBe(defaultSceneId);
      expect(await paths()).toEqual([
        '/Default Scene copy 2.excalidraw',
        '/Default Scene copy.excalidraw',
        '/Default Scene.excalidraw',
      ]);
      const content = await SceneService.getContentById({ roomId, sceneId: copy.id! });
      expect(content.elements.map((element) => element.id)).toContain('unsaved');
    });

    test('copies a folder with new rows for its scenes, but not into itself', async () => {
      tree.create(roomId, { name: 'Source', isFolder: true });
      tree.create(roomId, { name: 'Nested', isFolder: true, parentPath: '/Source' });
      const child = tree.create(roomId, { name: 'Child', parentPath: '/Source/Nested' });

      await tree.copy(roomId, { path: '/Source', parentPath: '/' });

      const copies = db
        .query<{ id: string; filePath: string }, [string, string]>(
          `SELECT id, filePath FROM scene WHERE room_id = ? AND name = ?`,
        )
        .all(roomId, 'Child');
      expect(copies.map((copy) => copy.filePath).toSorted()).toEqual([
        '/Source copy/Nested/Child.excalidraw',
        '/Source/Nested/Child.excalidraw',
      ]);
      expect(copies.find((copy) => copy.id !== child.id)).toBeDefined();
      expect(existsSync(sceneFile(roomId, 'Source copy', 'Nested', 'Child.excalidraw'))).toBe(true);

      for (const parentPath of ['/Source', '/Source/Nested']) {
        const error = await tree.copy(roomId, { path: '/Source', parentPath }).catch((e) => e);
        expect(error).toBeInstanceOf(BadRequestError);
      }
    });

    test('deletes a folder with its scenes, and moves players on them to the active scene', async () => {
      tree.create(roomId, { name: 'To Delete', isFolder: true });
      const doomed = tree.create(roomId, { name: 'Doomed', parentPath: '/To Delete' });
      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, doomed.id, defaultSceneId, 'Player', Permission.Player);

      await tree.delete(roomId, { path: '/To Delete' });

      expect(existsSync(sceneFile(roomId, 'To Delete'))).toBe(false);
      expect(rowOf(doomed.id!)).toBeNull();
      const player = db
        .query<{ scene_id: string }, [string]>(`SELECT scene_id FROM player WHERE id = ?`)
        .get(playerId);
      expect(player?.scene_id).toBe(defaultSceneId);
      expect(existsSync(STORAGE.resolve(roomId, 'scenes'))).toBe(true);
    });

    test('refuses to delete the active scene, or a folder with it', async () => {
      tree.create(roomId, { name: 'Active Folder', isFolder: true });
      tree.move(roomId, { path: '/Default Scene.excalidraw', parentPath: '/Active Folder' });

      for (const path of ['/Active Folder/Default Scene.excalidraw', '/Active Folder']) {
        const error = await tree.delete(roomId, { path }).catch((e) => e);
        expect(error).toBeInstanceOf(BadRequestError);
      }
      expect(existsSync(sceneFile(roomId, 'Active Folder', 'Default Scene.excalidraw'))).toBe(true);
    });
  });

  describe('getById / getContentById', () => {
    test('return the scene and its content', async () => {
      expect(SceneService.getById({ roomId, sceneId: defaultSceneId })).toMatchObject({
        id: defaultSceneId,
        name: 'Default Scene',
        roomId,
      });
      const content = await SceneService.getContentById({ roomId, sceneId: defaultSceneId });
      expect(content.elements).toHaveLength(3);
      expect(
        content.elements.filter((element) => element.customData?.layerId === 'gm'),
      ).toHaveLength(1);
    });

    test('throw for an unknown scene', () => {
      expect(() => SceneService.getById({ roomId, sceneId: crypto.randomUUID() })).toThrow();
    });

    test('players are not given elements of the GM layer', async () => {
      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, defaultSceneId, defaultSceneId, 'Player', Permission.Player);
      const token = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });

      const { status, data } = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(token) },
      });

      expect(status).toBe(200);
      const elements = (data as { elements: { customData?: { layerId?: string } }[] }).elements;
      expect(elements).toHaveLength(2);
      expect(elements.every((element) => element.customData?.layerId !== 'gm')).toBe(true);
    });
  });

  describe('activate', () => {
    test('sets the room scene, moves the players and notifies them', async () => {
      const scene = tree.create(roomId, { name: 'Activatable' });
      await copyTestSceneToStorage(roomId, scene.id!);
      const ownerId = RoomService.getById(roomId).ownerId;
      const token = await PlayerAuthentication.signAccessToken({
        userId: ownerId,
        roomId,
        name: 'Game Master',
        role: Permission.Gamemaster,
      });

      const client = ioClient(`http://localhost:${socketServer.port}`, {
        ...cookieAuth(token),
        transports: ['websocket'],
      });
      try {
        await waitFor(client, 'connect');
        await new Promise<void>((resolve) =>
          client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
        );

        const activated = waitFor<{ sceneId: string }>(client, WebsocketEvents.SCENE_ACTIVATE);
        await SceneService.activate({ roomId, sceneId: scene.id! });

        expect(RoomService.getById(roomId).activeSceneId).toBe(scene.id!);
        expect(await activated).toEqual({ sceneId: scene.id! });
        // The socket follows, so the player's changes reach the scene they are now shown.
        expect(SocketStore.getSockets({ userId: ownerId, roomId })[0]?.data.sceneId).toBe(
          scene.id!,
        );
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });
  });
});

describe('ScenesController', () => {
  let roomId: string;
  let defaultSceneId: string;
  let gmHeaders: { cookie: string };
  let playerHeaders: { cookie: string };

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    defaultSceneId = fixture.sceneId;
    await copyTestSceneToStorage(roomId, defaultSceneId);

    const gmToken = await PlayerAuthentication.signAccessToken({
      userId: fixture.ownerId,
      roomId,
      name: 'Game Master',
      role: Permission.Gamemaster,
    });
    gmHeaders = { cookie: playerCookie(gmToken) };

    const playerId = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(playerId, roomId, defaultSceneId, defaultSceneId, 'Player', Permission.Player);
    const playerToken = await PlayerAuthentication.signAccessToken({
      userId: playerId,
      roomId,
      name: 'Player',
      role: Permission.Player,
    });
    playerHeaders = { cookie: playerCookie(playerToken) };
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  test('manages scenes and folders alike, by path', async () => {
    const scenes = api.rooms({ id: roomId }).scenes;
    const headers = gmHeaders;

    expect(
      (await scenes.post({ name: 'Dungeon', isFolder: true }, { headers })).data,
    ).toMatchObject({ path: '/Dungeon', isFolder: true, id: null });
    const created = await scenes.post({ name: 'Level 1', parentPath: '/Dungeon' }, { headers });
    expect(created.data).toMatchObject({ path: '/Dungeon/Level 1.excalidraw', isFolder: false });
    const sceneId = created.data!.id!;

    const renamedFolder = await scenes.rename.post(
      { path: '/Dungeon', name: 'Crypt' },
      { headers },
    );
    expect(renamedFolder.data).toMatchObject({ path: '/Crypt' });

    const renamedScene = await scenes.rename.post(
      { path: '/Crypt/Level 1.excalidraw', name: 'Entrance' },
      { headers },
    );
    expect(renamedScene.data).toMatchObject({ id: sceneId, path: '/Crypt/Entrance.excalidraw' });

    const moved = await scenes.move.post(
      { path: '/Crypt/Entrance.excalidraw', parentPath: '/' },
      { headers },
    );
    expect(moved.data).toMatchObject({ id: sceneId, path: '/Entrance.excalidraw' });

    const copied = await scenes.copy.post({ path: '/Crypt', parentPath: '/' }, { headers });
    expect(copied.data).toMatchObject({ path: '/Crypt copy', isFolder: true });

    const listed = await scenes.get({ headers });
    expect(listed.data?.map((entry) => entry.path).toSorted()).toEqual([
      '/Crypt',
      '/Crypt copy',
      '/Default Scene.excalidraw',
      '/Entrance.excalidraw',
    ]);

    expect((await scenes.delete({ path: '/Entrance.excalidraw' }, { headers })).status).toBe(204);
    expect((await scenes.delete({ path: '/Crypt' }, { headers })).status).toBe(204);
    expect((await scenes.get({ headers })).data?.map((entry) => entry.path).toSorted()).toEqual([
      '/Crypt copy',
      '/Default Scene.excalidraw',
    ]);
  });

  test('broadcasts scene tree changes to room clients', async () => {
    const client = ioClient(`http://localhost:${socketServer.port}`, {
      extraHeaders: { cookie: playerHeaders.cookie },
      auth: { roomId },
      transports: ['websocket'],
    });

    try {
      await waitFor(client, 'connect');
      await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));

      const scenes = api.rooms({ id: roomId }).scenes;
      const updateTree = async (
        action: () => Promise<{ status: number }>,
        expectedStatus = 200,
      ) => {
        const updated = waitFor(client, WebsocketEvents.SCENES_UPDATE);
        expect((await action()).status).toBe(expectedStatus);
        await updated;
      };

      await updateTree(() =>
        scenes.post({ name: 'Folder', isFolder: true }, { headers: gmHeaders }),
      );
      await updateTree(() =>
        scenes.rename.post({ path: '/Folder', name: 'Archive' }, { headers: gmHeaders }),
      );
      await updateTree(() =>
        scenes.post({ name: 'Level', parentPath: '/Archive' }, { headers: gmHeaders }),
      );
      await updateTree(() =>
        scenes.copy.post({ path: '/Archive', parentPath: '/' }, { headers: gmHeaders }),
      );
      await updateTree(() =>
        scenes.move.post(
          { path: '/Archive/Level.excalidraw', parentPath: '/' },
          { headers: gmHeaders },
        ),
      );
      await updateTree(
        () => scenes.delete({ path: '/Level.excalidraw' }, { headers: gmHeaders }),
        204,
      );
      await updateTree(() => scenes.delete({ path: '/Archive' }, { headers: gmHeaders }), 204);
      await updateTree(() => scenes.delete({ path: '/Archive copy' }, { headers: gmHeaders }), 204);
    } finally {
      client.disconnect();
    }
  });

  test('returns the content of a scene by its id', async () => {
    const { status, data } = await api
      .rooms({ id: roomId })
      .scenes({ sceneId: defaultSceneId })
      .get({ headers: gmHeaders });
    expect(status).toBe(200);
    expect(data).toHaveProperty('elements');
  });

  test('activates a scene', async () => {
    const scene = SceneService.tree.create(roomId, { name: 'Next' });
    await copyTestSceneToStorage(roomId, scene.id!);
    const { status } = await api
      .rooms({ id: roomId })
      .scenes({ sceneId: scene.id! })
      .activate.post(undefined, { headers: gmHeaders });
    expect(status).toBe(204);
    expect(RoomService.getById(roomId).activeSceneId).toBe(scene.id!);
  });

  test('answers 400 when deleting the active scene', async () => {
    const { status } = await api
      .rooms({ id: roomId })
      .scenes.delete({ path: '/Default Scene.excalidraw' }, { headers: gmHeaders });
    expect(status).toBe(400);
  });

  test('answers 401 without a token and 403 for players', async () => {
    const scenes = api.rooms({ id: roomId }).scenes;
    expect((await scenes.get()).status).toBe(401);

    const headers = playerHeaders;
    expect((await scenes.get({ headers })).status).toBe(403);
    expect((await scenes.post({ name: 'X' }, { headers })).status).toBe(403);
    expect(
      (await scenes.move.post({ path: '/Default Scene.excalidraw', parentPath: '/' }, { headers }))
        .status,
    ).toBe(403);
    expect((await scenes({ sceneId: defaultSceneId }).get({ headers })).status).toBe(403);
    expect(
      (await scenes({ sceneId: defaultSceneId }).activate.post(undefined, { headers })).status,
    ).toBe(403);
  });
});
