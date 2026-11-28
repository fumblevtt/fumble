import { describe, expect, test } from 'bun:test';
import { appLink, parseAppLink } from '.';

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
