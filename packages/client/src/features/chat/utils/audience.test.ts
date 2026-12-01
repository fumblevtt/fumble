import type { ChatMessage } from '@fumblevtt/sdk';
import { beforeAll, describe, expect, test } from 'bun:test';
import { createInstance } from 'i18next';
import { audience, audienceLabel } from './audience';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    keySeparator: false,
    resources: {
      en: {
        translation: {
          'chat.whispered': 'GM roll',
          'chat.onlyYou': 'Only you',
          'chat.whisperTo': 'To {{names}}',
        },
      },
    },
  });
});

const message = (extra: Partial<Pick<ChatMessage, 'whisper' | 'recipients'>>): ChatMessage => ({
  kind: 'text',
  id: 'm',
  playerId: 'p',
  playerName: 'Player',
  at: 0,
  text: 'hello',
  ...extra,
});
const alice = { id: 'a', name: 'Alice' };
const bob = { id: 'b', name: 'Bob' };

describe('audience', () => {
  test('groups public, gamemaster and whispered messages apart', () => {
    expect(audience(message({}))).toBe('');
    expect(audience(message({ whisper: true }))).toBe('gm');
    expect(audience(message({ recipients: [alice, bob] }))).toBe('a,b');
    expect(audience(message({ recipients: [] }))).toBe('self');
  });

  test('labels who can read a message', () => {
    expect(audienceLabel(message({}), i18n.t)).toBeNull();
    expect(audienceLabel(message({ whisper: true }), i18n.t)).toBe('GM roll');
    expect(audienceLabel(message({ recipients: [] }), i18n.t)).toBe('Only you');
    expect(audienceLabel(message({ recipients: [alice, bob] }), i18n.t)).toBe('To Alice, Bob');
  });
});
