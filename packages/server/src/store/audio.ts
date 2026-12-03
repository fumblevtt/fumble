import {
  audioKey,
  type AudioPlayback,
  type AudioSettings,
  type AudioTarget,
} from '@fumblevtt/shared';

export type AudioTrackPlayback = AudioSettings & { duration: number | null };

type Entry = AudioTrackPlayback &
  AudioTarget & {
    startedAt: number;
    pausedAt: number | null;
  };

let rooms = new Map<string, Map<string, Entry>>();

export function _clearAudioStateForTesting(): void {
  rooms = new Map();
}

const elapsed = (entry: Entry, now: number) => ((entry.pausedAt ?? now) - entry.startedAt) / 1000;

const hasEnded = (entry: Entry, now: number) =>
  !entry.loop && entry.duration !== null && elapsed(entry, now) >= entry.duration;

function liveTracks(roomId: string, now: number) {
  const tracks = rooms.get(roomId);
  if (!tracks) return null;
  for (const [key, entry] of tracks) {
    if (hasEnded(entry, now)) tracks.delete(key);
  }
  return tracks;
}

export abstract class AudioStore {
  static play(roomId: string, target: AudioTarget, track: AudioTrackPlayback, now = Date.now()) {
    let tracks = liveTracks(roomId, now);
    if (!tracks) {
      tracks = new Map();
      rooms.set(roomId, tracks);
    }
    const entry = tracks.get(audioKey(target));
    if (entry && entry.pausedAt !== null) {
      entry.startedAt += now - entry.pausedAt;
      entry.pausedAt = null;
      return;
    }
    const { trackId, sceneId } = target;
    tracks.set(audioKey(target), { ...track, trackId, sceneId, startedAt: now, pausedAt: null });
  }

  static pause(roomId: string, target: AudioTarget, now = Date.now()): boolean {
    const entry = liveTracks(roomId, now)?.get(audioKey(target));
    if (!entry || entry.pausedAt !== null) return false;
    entry.pausedAt = now;
    return true;
  }

  static seek(roomId: string, target: AudioTarget, position: number, now = Date.now()): boolean {
    const entry = liveTracks(roomId, now)?.get(audioKey(target));
    if (!entry) return false;
    entry.startedAt = (entry.pausedAt ?? now) - position * 1000;
    return true;
  }

  static stop(roomId: string, target: AudioTarget): boolean {
    return rooms.get(roomId)?.delete(audioKey(target)) ?? false;
  }

  static stopAll(roomId: string, sceneId: string | null): boolean {
    const stopped = this.snapshot(roomId).filter((playback) => playback.sceneId === sceneId);
    for (const playback of stopped) this.stop(roomId, playback);
    return stopped.length > 0;
  }

  static update(
    roomId: string,
    target: AudioTarget,
    settings: Partial<AudioTrackPlayback>,
    now = Date.now(),
  ): boolean {
    const entry = liveTracks(roomId, now)?.get(audioKey(target));
    if (!entry) return false;
    if (entry.loop && settings.loop === false && entry.duration) {
      const finishedLoops = Math.floor(elapsed(entry, now) / entry.duration);
      entry.startedAt += finishedLoops * entry.duration * 1000;
    }
    Object.assign(entry, settings);
    return true;
  }

  static snapshot(roomId: string, now = Date.now()): AudioPlayback[] {
    return [...(liveTracks(roomId, now) ?? [])].map(([, entry]) => ({
      trackId: entry.trackId,
      sceneId: entry.sceneId,
      volume: entry.volume,
      loop: entry.loop,
      paused: entry.pausedAt !== null,
      position: elapsed(entry, now),
    }));
  }
}
