import type { AudioPlayback } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { formatTime, isOutOfSync, targetPosition } from './playback';

const playback: AudioPlayback = {
  trackId: 'rain',
  sceneId: null,
  volume: 1,
  loop: false,
  paused: false,
  position: 10,
};

describe('target position', () => {
  test('moves on from the position sent by the time passed since', () => {
    expect(targetPosition(playback, 2.5, 60)).toEqual({ position: 12.5, ended: false });
  });

  test('stays where a paused track was paused', () => {
    expect(targetPosition({ ...playback, paused: true }, 30, 60)).toEqual({
      position: 10,
      ended: false,
    });
  });

  test('wraps around for a looping track', () => {
    expect(targetPosition({ ...playback, loop: true, position: 125 }, 0, 60)).toEqual({
      position: 5,
      ended: false,
    });
  });

  test('has ended past the end of a track without loop', () => {
    expect(targetPosition({ ...playback, position: 59 }, 2, 60)).toEqual({
      position: 60,
      ended: true,
    });
  });

  test('cannot end a track whose length is not known yet', () => {
    expect(targetPosition({ ...playback, position: 500 }, 0, Number.NaN)).toEqual({
      position: 500,
      ended: false,
    });
  });
});

describe('out of sync', () => {
  const options = { duration: 60, loop: false, tolerance: 0.5 };

  test('tolerates small differences', () => {
    expect(isOutOfSync(10, 10.4, options)).toBe(false);
    expect(isOutOfSync(10, 11, options)).toBe(true);
  });

  test('measures across the loop point of a looping track', () => {
    expect(isOutOfSync(59.9, 0.1, { ...options, loop: true })).toBe(false);
    expect(isOutOfSync(59.9, 0.1, options)).toBe(true);
  });
});

describe('formatTime', () => {
  test('shows minutes and seconds, and hours once there are any', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(75.9)).toBe('1:15');
    expect(formatTime(3725)).toBe('1:02:05');
  });
});
