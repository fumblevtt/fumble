import { describe, expect, test } from 'bun:test';
import { validatePath } from './path';

describe('validatePath', () => {
  test('returns the segments of a relative path', () => {
    expect(validatePath('foo')).toEqual(['foo']);
    expect(validatePath('room/scenes/scene1.excalidraw')).toEqual([
      'room',
      'scenes',
      'scene1.excalidraw',
    ]);
  });

  test('ignores a leading slash', () => {
    expect(validatePath('/sub/leaf')).toEqual(['sub', 'leaf']);
  });

  test('returns no segments for the root', () => {
    expect(validatePath('/')).toEqual([]);
  });

  test('accepts dots inside a segment', () => {
    expect(validatePath('Wait.. what')).toEqual(['Wait.. what']);
  });

  test('throws on empty segments', () => {
    expect(() => validatePath('')).toThrow('Invalid path segment');
    expect(() => validatePath('a//b')).toThrow('Invalid path segment');
    expect(() => validatePath('a/')).toThrow('Invalid path segment');
    expect(() => validatePath('//a')).toThrow('Invalid path segment');
  });

  test('throws on . and .. segments', () => {
    expect(() => validatePath('.')).toThrow('Invalid path segment');
    expect(() => validatePath('..')).toThrow('Invalid path segment');
    expect(() => validatePath('sub/..')).toThrow('Invalid path segment');
    expect(() => validatePath('/sub/../etc')).toThrow('Invalid path segment');
  });

  test('throws on backslashes', () => {
    expect(() => validatePath('a\\b')).toThrow('Invalid path segment');
    expect(() => validatePath('..\\etc')).toThrow('Invalid path segment');
  });
});
