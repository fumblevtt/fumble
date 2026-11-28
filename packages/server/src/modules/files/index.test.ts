import { treaty } from '@elysiajs/eden';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { PlayerAuthentication } from '@server/auth/player';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  waitFor,
  playerCookie,
} from '@server/test/helpers';
import type { TestSocketServer } from '@server/test/helpers';
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import Elysia from 'elysia';
import { io as ioClient } from 'socket.io-client';
import { FilesController } from './index';
import { FileService } from './service';
import { SceneService } from '../scene/service';

const db = getTestDatabase();
const processFileAction = RoomStore.processFileAction.bind(RoomStore);
// Restored after each test so the mocks do not leak into other test files.
const realRoomStore = {
  processFileAction: Object.getOwnPropertyDescriptor(RoomStore, 'processFileAction')!,
};

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

afterEach(() => {
  Object.defineProperties(RoomStore, realRoomStore);
  cleanupTestStorage();
});

const app = new Elysia().use(FilesController);
const emptyImage = { dataURL: 'data:image/png;base64,', mimeType: 'image/png' };
const api = treaty(app);

describe('FileService', () => {
  let roomId: string;
  let userId: string;
  let sceneId: string;
  let processFileActionMock: ReturnType<typeof mock>;

  beforeEach(async () => {
    ({ roomId, ownerId: userId, sceneId } = createRoomFixture(db));
    await copyTestSceneToStorage(roomId, sceneId);
    processFileActionMock = mock(() => undefined);
    RoomStore.processFileAction = processFileActionMock as typeof RoomStore.processFileAction;
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('addFile', () => {
    test('should persist the file in the scene file', async () => {
      RoomStore.processFileAction = processFileAction;

      const fileId = crypto.randomUUID();
      const fileData = { dataURL: 'data:image/png;base64,abc', mimeType: 'image/png' };

      await FileService.addFile(roomId, userId, { id: fileId, file: fileData });

      const sceneFile = (await Bun.file(
        STORAGE.getSceneFilePath(roomId, 'Default Scene'),
      ).json()) as { files: Record<string, unknown> };
      // With the id Excalidraw finds it by after a reload.
      expect(sceneFile.files[fileId]).toEqual({
        ...fileData,
        id: fileId,
        created: expect.any(Number),
      });
    });

    test('should process file action and emit to room except sender', async () => {
      const fileId = crypto.randomUUID();
      const fileData = { dataURL: 'data:image/png;base64,abc', mimeType: 'image/png' };

      const token = await PlayerAuthentication.signAccessToken({
        userId,
        roomId,
        name: 'GM',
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

        await FileService.addFile(roomId, userId, { id: fileId, file: fileData });

        const storedFile = { ...fileData, id: fileId, created: expect.any(Number) };
        expect(processFileActionMock).toHaveBeenCalledWith(roomId, sceneId, [
          'create',
          fileId,
          storedFile,
        ]);

        const payload = await waitFor<[string, string, unknown]>(client, WebsocketEvents.FILES);
        expect(payload).toEqual(['create', fileId, storedFile]);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });

    test('should throw 400 when user has no active scene', async () => {
      db.query(`UPDATE player SET scene_id = NULL WHERE id = ?`).run(userId);

      expect(FileService.addFile(roomId, userId, { id: 'f1', file: emptyImage })).rejects.toThrow();
    });
  });

  describe('sender', () => {
    test('uses the scene of the sending connection and does not echo to it', async () => {
      const otherSceneId = crypto.randomUUID();
      SceneService.create({ roomId, sceneId: otherSceneId, name: 'Other' });
      const token = await PlayerAuthentication.signAccessToken({
        userId,
        roomId,
        name: 'GM',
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
        const [socket] = SocketStore.getSockets({ roomId, userId });
        if (!socket) throw new Error('socket missing');
        socket.data.sceneId = otherSceneId;
        const echoed: unknown[] = [];
        client.on(WebsocketEvents.FILES, (payload: unknown) => echoed.push(payload));

        await FileService.removeFile(roomId, userId, 'f1', socket.id);
        await Bun.sleep(50);

        expect(processFileActionMock).toHaveBeenCalledWith(roomId, otherSceneId, ['delete', 'f1']);
        expect(echoed).toEqual([]);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });
  });

  describe('removeFile', () => {
    test('should process delete action and emit to entire room', async () => {
      const fileId = crypto.randomUUID();

      const token = await PlayerAuthentication.signAccessToken({
        userId,
        roomId,
        name: 'GM',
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

        await FileService.removeFile(roomId, userId, fileId);

        expect(processFileActionMock).toHaveBeenCalledWith(roomId, sceneId, ['delete', fileId]);

        const payload = await waitFor<[string, string]>(client, WebsocketEvents.FILES);
        expect(payload).toEqual(['delete', fileId]);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });

    test('should throw 400 when user has no active scene', async () => {
      db.query(`UPDATE player SET scene_id = NULL WHERE id = ?`).run(userId);

      expect(FileService.removeFile(roomId, userId, 'f1')).rejects.toThrow();
    });
  });
});

describe('FilesController', () => {
  let roomId: string;
  let userId: string;
  let sceneId: string;
  let token: string;
  let processFileActionMock: ReturnType<typeof mock>;

  beforeEach(async () => {
    ({ roomId, ownerId: userId, sceneId } = createRoomFixture(db));
    await copyTestSceneToStorage(roomId, sceneId);

    token = await PlayerAuthentication.signAccessToken({
      userId,
      roomId,
      name: 'Game Master',
      role: Permission.Gamemaster,
    });

    processFileActionMock = mock(() => undefined as any);
    RoomStore.processFileAction = processFileActionMock as any;
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('POST /rooms/:id/files', () => {
    test('should return 204 when file is added', async () => {
      const { status } = await api.rooms({ id: roomId }).files.post(
        {
          id: crypto.randomUUID(),
          file: { dataURL: 'data:image/png;base64,x', mimeType: 'image/png' },
        },
        { headers: { cookie: playerCookie(token) } },
      );

      expect(status).toBe(204);
      expect(processFileActionMock).toHaveBeenCalled();
    });

    test('should return 401 without token', async () => {
      const { status } = await api.rooms({ id: roomId }).files.post({ id: 'f1', file: emptyImage });
      expect(status).toBe(401);
    });

    test('should return 400 when user has no active scene', async () => {
      db.query(`UPDATE player SET scene_id = NULL WHERE id = ?`).run(userId);

      const { status } = await api
        .rooms({ id: roomId })
        .files.post({ id: 'f1', file: emptyImage }, { headers: { cookie: playerCookie(token) } });

      expect(status).toBe(400);
    });
  });

  describe('DELETE /rooms/:id/files/:fileId', () => {
    test('should return 204 when file is removed', async () => {
      const fileId = crypto.randomUUID();

      const { status } = await api
        .rooms({ id: roomId })
        .files({ fileId })
        .delete(undefined, {
          headers: { cookie: playerCookie(token) },
        });

      expect(status).toBe(204);
      expect(processFileActionMock).toHaveBeenCalledWith(roomId, sceneId, ['delete', fileId]);
    });

    test('should return 401 without token', async () => {
      const { status } = await api.rooms({ id: roomId }).files({ fileId: 'f1' }).delete();
      expect(status).toBe(401);
    });

    test('should return 400 when user has no active scene', async () => {
      db.query(`UPDATE player SET scene_id = NULL WHERE id = ?`).run(userId);

      const { status } = await api
        .rooms({ id: roomId })
        .files({ fileId: 'f1' })
        .delete(undefined, {
          headers: { cookie: playerCookie(token) },
        });

      expect(status).toBe(400);
    });
  });
});
