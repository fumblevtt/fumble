import { STORAGE } from '@server/config/storage';
import { cleanupTestStorage } from '@server/test/helpers';
import { afterAll, describe, expect, test } from 'bun:test';

afterAll(() => {
  cleanupTestStorage();
});

describe('resolvePathUnderRoot', () => {
  test('returns path under root for valid segments', () => {
    const root = STORAGE.getRootDir();
    const p = STORAGE.resolve('room1', 'scenes', 'scene1.excalidraw');
    expect(p).toContain(root);
    expect(p).toEndWith('room1/scenes/scene1.excalidraw');
  });

  test('rejects path traversal via .. (invalid segment)', () => {
    expect(() => STORAGE.resolve('..')).toThrow('Invalid path segment');
    expect(() => STORAGE.resolve('room', '..')).toThrow('Invalid path segment');
    expect(() => STORAGE.resolve('room', '..', 'etc')).toThrow('Invalid path segment');
  });

  test('accepts names that contain dots', () => {
    expect(STORAGE.resolve('room', 'Wait.. what.excalidraw')).toEndWith(
      'room/Wait.. what.excalidraw',
    );
  });

  test('throws on invalid segment', () => {
    expect(() => STORAGE.resolve('room', '')).toThrow('Invalid path segment');
    expect(() => STORAGE.resolve('.')).toThrow('Invalid path segment');
    expect(() => STORAGE.resolve('room', '..')).toThrow('Invalid path segment');
  });
});

describe('resolveRequestPathUnderRoot', () => {
  test('returns storage root for empty segments', () => {
    const p = STORAGE.resolve();
    expect(p).toBe(STORAGE.getRootDir());
  });

  test('returns resolved path for non-empty segments', () => {
    const p = STORAGE.resolve('a', 'b');
    expect(p).toContain(STORAGE.getRootDir());
    expect(p).toEndWith('a/b');
  });
});

describe('getSceneFilePath', () => {
  test('returns path under root with roomId and sceneId', () => {
    const p = STORAGE.getSceneFilePath('r1', 's1');
    expect(p).toEndWith('r1/scenes/s1.excalidraw');
    expect(p).toContain(STORAGE.getRootDir());
  });
});

describe('getRoomRoot', () => {
  test('returns room directory under root', () => {
    const p = STORAGE.getRoomRoot('room-id');
    expect(p).toEndWith('room-id');
    expect(p).toContain(STORAGE.getRootDir());
  });
});

describe('getSceneDir', () => {
  test('returns scenes directory under room', () => {
    const p = STORAGE.getSceneDir('room-id');
    expect(p).toEndWith('room-id/scenes');
    expect(p).toContain(STORAGE.getRootDir());
  });
});

describe('getRoomFilePath', () => {
  test('returns file path under room', () => {
    const p = STORAGE.getRoomFilePath('room-id', 'file.png');
    expect(p).toEndWith('room-id/file.png');
    expect(p).toContain(STORAGE.getRootDir());
  });

  test('throws on invalid fileName', () => {
    expect(() => STORAGE.getRoomFilePath('room', '..')).toThrow('Invalid path segment');
    expect(() => STORAGE.getRoomFilePath('room', '..\\etc')).toThrow('Invalid path segment');
  });

  test('keeps a fileName with a leading slash inside the room', () => {
    expect(STORAGE.getRoomFilePath('room', '/etc')).toBe(STORAGE.resolve('room', 'etc'));
  });
});

describe('getSceneFilePathForContent', () => {
  test('returns default scene path when filePath is /', () => {
    const p = STORAGE.getSceneFilePathForContent('r1', 's1', '/');
    expect(p).toEndWith('r1/scenes/s1.excalidraw');
    expect(p).toBe(STORAGE.getSceneFilePath('r1', 's1'));
  });

  test('returns path with subpath when filePath is not root', () => {
    const p = STORAGE.getSceneFilePathForContent('r1', 's1', 'sub/leaf');
    expect(p).toEndWith('r1/scenes/sub/leaf/s1.excalidraw');
    expect(p).toContain(STORAGE.getRootDir());
  });

  test('uses the complete path when filePath includes a scene file', () => {
    const p = STORAGE.getSceneFilePathForContent('r1', 's1', '/sub/leaf/s1.excalidraw');
    expect(p).toEndWith('r1/scenes/sub/leaf/s1.excalidraw');
  });
});
