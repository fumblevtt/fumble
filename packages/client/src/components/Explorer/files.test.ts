import { describe, expect, test } from 'bun:test';
import { isAudioFile, isImageFile, isJsonFile, isNoteFile } from './files';

const file = (type: string, name = '') => ({ type, name });

describe('dropped file types', () => {
  test('tokens take images', () => {
    expect(isImageFile(file('image/webp', 'map.webp'))).toBe(true);
    expect(isImageFile(file('application/pdf', 'rules.pdf'))).toBe(false);
  });

  test('audio comes as many types, or with none but a known name', () => {
    for (const type of ['audio/mpeg', 'application/ogg', 'video/ogg', 'video/mp4', 'video/webm']) {
      expect(isAudioFile(file(type)), type).toBe(true);
    }
    expect(isAudioFile(file('', 'drums.FLAC'))).toBe(true);
    expect(isAudioFile(file('image/png', 'map.png'))).toBe(false);
    expect(isAudioFile(file('', 'notes.txt'))).toBe(false);
  });

  test('characters are JSON, whatever type the system gives it', () => {
    expect(isJsonFile(file('application/json'))).toBe(true);
    expect(isJsonFile(file('text/plain', 'hero.json'))).toBe(true);
    expect(isJsonFile(file('text/plain', 'hero.txt'))).toBe(false);
    expect(isJsonFile(file('image/png', 'map.png'))).toBe(false);
  });

  test('notes take images and every text file the server keeps', () => {
    for (const name of ['lore.md', 'LORE.MD', 'plain.txt', 'data.json', 'script.ts', 'page.html']) {
      expect(isNoteFile(file('', name)), name).toBe(true);
    }
    for (const type of [
      'image/png',
      'text/markdown',
      'application/xml',
      'application/javascript',
    ]) {
      expect(isNoteFile(file(type)), type).toBe(true);
    }
    for (const type of ['application/zip', 'application/pdf', 'audio/mpeg', 'video/mp4']) {
      expect(isNoteFile(file(type)), type).toBe(false);
    }
    expect(isNoteFile(file('', 'campaign.zip'))).toBe(false);
    expect(isNoteFile(file('application/zip', 'campaign.zip'))).toBe(false);
  });

  test('a type unknown while dragging is not refused', () => {
    for (const accepts of [isAudioFile, isJsonFile, isNoteFile]) {
      expect(accepts(file(''))).toBe(true);
    }
  });
});
