import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
} from '@server/test/helpers';
import type { LayeredBinaryFileData, LayeredElement } from '@fumblevtt/shared';
import { afterEach, describe, expect, test } from 'bun:test';
import { RoomStore, _clearRoomStateForTesting } from './rooms';

const db = getTestDatabase();

afterEach(() => {
  _clearRoomStateForTesting();
  cleanupTestStorage();
  db.run('DELETE FROM room');
});

function makeElement(id: string): LayeredElement {
  return {
    id,
    index: 'a1',
    type: 'rectangle',
    customData: { layerId: 'default', ownerId: 'user-1' },
  } as LayeredElement;
}

function makeFile(id: string): LayeredBinaryFileData {
  return {
    id: id as LayeredBinaryFileData['id'],
    mimeType: 'image/png',
    dataURL: 'data:image/png;base64,abc' as LayeredBinaryFileData['dataURL'],
    created: Date.now(),
    layerId: 'default',
    ownerId: 'user-1',
  };
}

describe('RoomStore', () => {
  describe('getRoom', () => {
    test('creates a new room on first access', () => {
      const roomId = crypto.randomUUID();
      const room = RoomStore.getRoom(roomId);
      expect(room).toEqual({ users: {}, scenes: {} });
    });

    test('returns the same room object on repeated calls', () => {
      const roomId = crypto.randomUUID();
      const a = RoomStore.getRoom(roomId);
      const b = RoomStore.getRoom(roomId);
      expect(a).toBe(b);
    });
  });

  describe('getScene', () => {
    test('creates a new scene on first access', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const scene = RoomStore.getScene({ roomId, sceneId });
      expect(scene).toEqual({
        users: {},
        elements: {},
        files: {},
        settings: { gridModeEnabled: false, gridStep: 5 },
        loaded: false,
      });
    });

    test('returns the same scene object on repeated calls', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const a = RoomStore.getScene({ roomId, sceneId });
      const b = RoomStore.getScene({ roomId, sceneId });
      expect(a).toBe(b);
    });
  });

  describe('loadScene', () => {
    test('loads elements and files from the scene file', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const element = makeElement('el-1');
      const file = makeFile('file-1');
      await copyTestSceneToStorage(roomId, sceneId, {
        elements: [element],
        files: { 'file-1': file },
      });

      const scene = await RoomStore.loadScene({ roomId, sceneId });

      expect(scene.elements['el-1']).toEqual(element);
      expect(scene.files['file-1']).toEqual(file);
    });

    test('gives files saved without an id the id they are stored under', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const { id: _id, created: _created, ...withoutId } = makeFile('file-2');
      await copyTestSceneToStorage(roomId, sceneId, { files: { 'file-2': withoutId } });

      const scene = await RoomStore.loadScene({ roomId, sceneId });

      expect(scene.files['file-2']).toEqual({
        ...withoutId,
        id: 'file-2',
        created: expect.any(Number),
      } as never);
    });

    test('defaults to empty collections when file has no elements or files', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      await copyTestSceneToStorage(roomId, sceneId, { elements: [], files: {} });

      const scene = await RoomStore.loadScene({ roomId, sceneId });

      expect(scene.elements).toEqual({});
      expect(scene.files).toEqual({});
    });

    test('reads scene from correct path on disk', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const element = makeElement('el-2');
      await copyTestSceneToStorage(roomId, sceneId, { elements: [element] });

      const scene = await RoomStore.loadScene({ roomId, sceneId });

      expect(scene.elements['el-2']).toEqual(element);
    });
  });

  describe('loadScene / persistScene', () => {
    test('keeps unsaved changes of a loaded scene instead of reloading the file', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      await copyTestSceneToStorage(roomId, sceneId, { elements: [makeElement('saved')] });
      await RoomStore.loadScene({ roomId, sceneId });
      RoomStore.processElementAction(roomId, sceneId, [
        'create',
        'unsaved',
        makeElement('unsaved'),
      ]);

      const scene = await RoomStore.loadScene({ roomId, sceneId });

      expect(Object.keys(scene.elements).sort()).toEqual(['saved', 'unsaved']);
    });

    test('loads a scene once for concurrent callers', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      await copyTestSceneToStorage(roomId, sceneId, { elements: [makeElement('el-1')] });

      const [a, b] = await Promise.all([
        RoomStore.loadScene({ roomId, sceneId }),
        RoomStore.loadScene({ roomId, sceneId }),
      ]);

      expect(a).toBe(b);
    });

    test('never writes a scene that was not loaded over its file', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const path = await copyTestSceneToStorage(roomId, sceneId, {
        elements: [makeElement('saved')],
      });
      // Joining creates the scene in memory without its content, as navigating to it used to.
      RoomStore.joinScene({ roomId, sceneId, socketId: 'sock-1', userId: 'user-1' });
      RoomStore.processElementAction(roomId, sceneId, ['create', 'new', makeElement('new')]);

      await RoomStore.persistScene({ roomId, sceneId });

      const saved = (await Bun.file(path).json()) as { elements: LayeredElement[] };
      expect(saved.elements.map((element) => element.id)).toEqual(['saved']);
    });

    test('writes a loaded scene with its changes', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const path = await copyTestSceneToStorage(roomId, sceneId, {
        elements: [makeElement('saved')],
      });
      await RoomStore.loadScene({ roomId, sceneId });
      RoomStore.processElementAction(roomId, sceneId, ['create', 'new', makeElement('new')]);

      await RoomStore.persistScene({ roomId, sceneId });

      const saved = (await Bun.file(path).json()) as { elements: LayeredElement[] };
      expect(saved.elements.map((element) => element.id).sort()).toEqual(['new', 'saved']);
    });

    test('forgets an unloaded scene, so a pending save cannot write it', async () => {
      const { roomId, sceneId } = createRoomFixture(db);
      const path = await copyTestSceneToStorage(roomId, sceneId, {
        elements: [makeElement('saved')],
      });
      await RoomStore.loadScene({ roomId, sceneId });
      RoomStore.unloadScene({ roomId, sceneId });

      await RoomStore.persistScene({ roomId, sceneId });

      const saved = (await Bun.file(path).json()) as { elements: LayeredElement[] };
      expect(saved.elements.map((element) => element.id)).toEqual(['saved']);
    });
  });

  describe('joinRoom / leaveRoom', () => {
    test('joinRoom adds the socket→user mapping', () => {
      const roomId = crypto.randomUUID();
      const socketId = 'sock-1';
      const userId = 'user-1';

      RoomStore.joinRoom({ roomId, socketId, userId });
      expect(RoomStore.getRoom(roomId).users[socketId]).toBe(userId);
    });

    test('leaveRoom removes the socket→user mapping', () => {
      const roomId = crypto.randomUUID();
      const socketId = 'sock-2';
      const userId = 'user-2';

      RoomStore.joinRoom({ roomId, socketId, userId });
      RoomStore.leaveRoom({ roomId, socketId });
      expect(RoomStore.getRoom(roomId).users[socketId]).toBeUndefined();
    });

    test('leaveRoom is a no-op for an unknown socket', () => {
      const roomId = crypto.randomUUID();
      expect(() => RoomStore.leaveRoom({ roomId, socketId: 'ghost' })).not.toThrow();
    });
  });

  describe('joinScene / leaveScene', () => {
    test('joinScene adds the socket→user mapping to the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const socketId = 'sock-3';
      const userId = 'user-3';

      RoomStore.joinScene({ roomId, sceneId, socketId, userId });
      expect(RoomStore.getScene({ roomId, sceneId }).users[socketId]).toBe(userId);
    });

    test('leaveScene removes the socket→user mapping from the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const socketId = 'sock-4';
      const userId = 'user-4';

      RoomStore.joinScene({ roomId, sceneId, socketId, userId });
      RoomStore.leaveScene({ roomId, sceneId, socketId });
      expect(RoomStore.getScene({ roomId, sceneId }).users[socketId]).toBeUndefined();
    });
  });

  describe('isUserOnline', () => {
    test('returns true when user has a socket in the room', () => {
      const roomId = crypto.randomUUID();
      const userId = 'user-online';

      RoomStore.joinRoom({ roomId, socketId: 'sock-online', userId });
      expect(RoomStore.isUserOnline({ roomId, userId })).toBe(true);
    });

    test('returns false when user has no socket in the room', () => {
      const roomId = crypto.randomUUID();
      expect(RoomStore.isUserOnline({ roomId, userId: 'user-offline' })).toBe(false);
    });

    test('returns false for an unknown room', () => {
      expect(RoomStore.isUserOnline({ roomId: crypto.randomUUID(), userId: 'x' })).toBe(false);
    });
  });

  describe('processElementAction', () => {
    test('create — adds the element to the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const element = makeElement('el-create');

      const { scene, id } = RoomStore.processElementAction(roomId, sceneId, [
        'create',
        'el-create',
        element,
      ]);

      expect(id).toBe('el-create');
      expect(scene.elements['el-create']).toEqual(element);
    });

    test('update — merges partial data onto the existing element', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const element = makeElement('el-upd');

      RoomStore.processElementAction(roomId, sceneId, ['create', 'el-upd', element]);
      RoomStore.processElementAction(roomId, sceneId, [
        'update',
        'el-upd',
        { type: 'ellipse' } as any,
      ]);

      const scene = RoomStore.getScene({ roomId, sceneId });
      expect(scene.elements['el-upd'].type).toBe('ellipse');
      expect(scene.elements['el-upd'].id).toBe('el-upd');
    });

    test('update — is a no-op when the element does not exist', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();

      expect(() =>
        RoomStore.processElementAction(roomId, sceneId, [
          'update',
          'ghost',
          { type: 'text' } as any,
        ]),
      ).not.toThrow();
      expect(RoomStore.getScene({ roomId, sceneId }).elements['ghost']).toBeUndefined();
    });

    test('delete — removes the element from the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const element = makeElement('el-del');

      RoomStore.processElementAction(roomId, sceneId, ['create', 'el-del', element]);
      RoomStore.processElementAction(roomId, sceneId, ['delete', 'el-del']);

      expect(RoomStore.getScene({ roomId, sceneId }).elements['el-del']).toBeUndefined();
    });
  });

  describe('processFileAction', () => {
    test('create — adds the file to the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const file = makeFile('f-create');

      const scene = RoomStore.processFileAction(roomId, sceneId, ['create', 'f-create', file]);

      expect(scene.files['f-create']).toEqual(file);
    });

    test('update — merges partial data onto the existing file', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const file = makeFile('f-upd');

      RoomStore.processFileAction(roomId, sceneId, ['create', 'f-upd', file]);
      RoomStore.processFileAction(roomId, sceneId, [
        'update',
        'f-upd',
        { mimeType: 'image/jpeg' } as any,
      ]);

      const scene = RoomStore.getScene({ roomId, sceneId });
      expect(scene.files['f-upd']!.mimeType).toBe('image/jpeg');
    });

    test('update — is a no-op when the file does not exist', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();

      expect(() =>
        RoomStore.processFileAction(roomId, sceneId, ['update', 'ghost', {} as any]),
      ).not.toThrow();
    });

    test('delete — removes the file from the scene', () => {
      const roomId = crypto.randomUUID();
      const sceneId = crypto.randomUUID();
      const file = makeFile('f-del');

      RoomStore.processFileAction(roomId, sceneId, ['create', 'f-del', file]);
      RoomStore.processFileAction(roomId, sceneId, ['delete', 'f-del']);

      expect(RoomStore.getScene({ roomId, sceneId }).files['f-del']).toBeUndefined();
    });
  });
});
