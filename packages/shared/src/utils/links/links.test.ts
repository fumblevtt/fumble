import { describe, expect, test } from 'bun:test';
import { appLink, parseAppLink, parseElementLink } from '.';

describe('app links', () => {
  test('round-trips every kind', () => {
    for (const kind of ['scene', 'note', 'audio', 'character'] as const) {
      expect(parseAppLink(appLink(kind, 'a1-B2_c3'))).toEqual({ kind, id: 'a1-B2_c3' });
    }
  });

  test('rejects other links', () => {
    for (const link of [
      null,
      '',
      'https://example.com',
      'fumble://token/abc',
      'fumble://note/',
      'fumble://note/a/b',
      'fumble://note/a?b',
    ]) {
      expect(parseAppLink(link)).toBeNull();
    }
  });
});

describe('element links', () => {
  test('reads the room, scene and element of a board link on any host', () => {
    expect(parseElementLink('https://vtt.example/room/r1/scene/s1?element=e1')).toEqual({
      roomId: 'r1',
      sceneId: 's1',
      elementId: 'e1',
    });
    for (const link of [
      null,
      'fumble://note/n1',
      'https://x/room/r1/scene/s1',
      'https://x/room/r1?element=e1',
      'not a url',
    ]) {
      expect(parseElementLink(link)).toBeNull();
    }
  });
});
