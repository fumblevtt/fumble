import { afterEach, expect, test } from 'bun:test';
import { _clearAudioStateForTesting, AudioStore } from './audio';

const roomId = 'room';
const rain = { volume: 0.5, loop: true, duration: 60 };
const thunder = { volume: 1, loop: false, duration: 4 };

afterEach(() => _clearAudioStateForTesting());

test('reports the position of each track as of the moment it is asked', () => {
  AudioStore.play(roomId, 'rain', rain, 1_000);
  AudioStore.play(roomId, 'thunder', thunder, 3_000);

  expect(AudioStore.snapshot(roomId, 4_500)).toEqual([
    { trackId: 'rain', volume: 0.5, loop: true, paused: false, position: 3.5 },
    { trackId: 'thunder', volume: 1, loop: false, paused: false, position: 1.5 },
  ]);
});

test('a paused track keeps its position and resumes from it', () => {
  AudioStore.play(roomId, 'rain', rain, 0);
  expect(AudioStore.pause(roomId, 'rain', 10_000)).toBe(true);
  expect(AudioStore.pause(roomId, 'rain', 12_000)).toBe(false);
  expect(AudioStore.snapshot(roomId, 30_000)[0]).toMatchObject({ paused: true, position: 10 });

  AudioStore.play(roomId, 'rain', rain, 30_000);
  expect(AudioStore.snapshot(roomId, 32_000)[0]).toMatchObject({ paused: false, position: 12 });
});

test('playing a playing track starts it over', () => {
  AudioStore.play(roomId, 'rain', rain, 0);
  AudioStore.play(roomId, 'rain', rain, 20_000);
  expect(AudioStore.snapshot(roomId, 21_000)[0]?.position).toBe(1);
});

test('a track without loop is dropped once it has played to the end', () => {
  AudioStore.play(roomId, 'thunder', thunder, 0);
  expect(AudioStore.snapshot(roomId, 3_999)).toHaveLength(1);
  expect(AudioStore.snapshot(roomId, 4_000)).toEqual([]);
});

test('a track of unknown length is kept until it is stopped', () => {
  AudioStore.play(roomId, 'thunder', { ...thunder, duration: null }, 0);
  expect(AudioStore.snapshot(roomId, 3_600_000)).toHaveLength(1);
  expect(AudioStore.stop(roomId, 'thunder')).toBe(true);
  expect(AudioStore.stop(roomId, 'thunder')).toBe(false);
  expect(AudioStore.snapshot(roomId)).toEqual([]);
});

test('turning loop off lets the current pass finish', () => {
  AudioStore.play(roomId, 'rain', rain, 0);
  expect(AudioStore.update(roomId, 'rain', { loop: false, volume: 0.2 }, 150_000)).toBe(true);

  expect(AudioStore.snapshot(roomId, 150_000)).toEqual([
    { trackId: 'rain', volume: 0.2, loop: false, paused: false, position: 30 },
  ]);
  expect(AudioStore.snapshot(roomId, 179_999)).toHaveLength(1);
  expect(AudioStore.snapshot(roomId, 180_000)).toEqual([]);
});

test('settings of a track that is not playing change nothing', () => {
  expect(AudioStore.update(roomId, 'rain', { volume: 0.1 })).toBe(false);
  expect(AudioStore.snapshot(roomId)).toEqual([]);
});

test('stop all ends every track of the room only', () => {
  AudioStore.play(roomId, 'rain', rain, 0);
  AudioStore.play('other', 'rain', rain, 0);
  expect(AudioStore.stopAll(roomId)).toBe(true);
  expect(AudioStore.stopAll(roomId)).toBe(false);
  expect(AudioStore.snapshot(roomId, 1_000)).toEqual([]);
  expect(AudioStore.snapshot('other', 1_000)).toHaveLength(1);
});

test('seeking moves a playing or paused track to the given position', () => {
  AudioStore.play(roomId, 'rain', rain, 0);
  expect(AudioStore.seek(roomId, 'rain', 42, 5_000)).toBe(true);
  expect(AudioStore.snapshot(roomId, 7_000)[0]?.position).toBe(44);

  AudioStore.pause(roomId, 'rain', 8_000);
  expect(AudioStore.seek(roomId, 'rain', 3, 9_000)).toBe(true);
  expect(AudioStore.snapshot(roomId, 20_000)[0]).toMatchObject({ paused: true, position: 3 });
  AudioStore.play(roomId, 'rain', rain, 20_000);
  expect(AudioStore.snapshot(roomId, 21_000)[0]?.position).toBe(4);

  expect(AudioStore.seek(roomId, 'thunder', 1)).toBe(false);
});
