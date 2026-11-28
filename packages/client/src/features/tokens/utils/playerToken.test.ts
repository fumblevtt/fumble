import { createPlayerTokenTemplate, tokenAppearance } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';

describe('player token templates', () => {
  test('uses the player name and color as a letter-token fallback when no avatar exists', () => {
    const token = createPlayerTokenTemplate({ id: 'player-1', name: 'Ranger', alias: 'Ari' }, null);

    expect(token).toMatchObject({
      name: 'Ari',
      image: null,
      playerId: 'player-1',
      width: 1,
      height: 1,
    });
    expect(token.ringColor).toBeString();
    expect(tokenAppearance(token)).not.toHaveProperty('playerId');
    expect(tokenAppearance(token)).not.toHaveProperty('width');
  });

  test('takes the imported avatar as its portrait', () => {
    const image = 'data:image/webp;base64,AAAA';
    expect(createPlayerTokenTemplate({ id: 'p', name: 'Ranger' }, image).image).toBe(image);
  });
});
