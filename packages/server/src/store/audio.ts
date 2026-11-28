import type { AudioPlayback, AudioSettings } from '@fumblevtt/shared';

export type AudioTrackPlayback = AudioSettings & { duration: number | null };

type Entry = AudioTrackPlayback & {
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
  for (const [trackId, entry] of tracks) {
    if (hasEnded(entry, now)) tracks.delete(trackId);
  }
  return tracks;
}

export abstract class AudioStore {
  static play(roomId: string, trackId: string, track: AudioTrackPlayback, now = Date.now()) {
    let tracks = liveTracks(roomId, now);
    if (!tracks) {
      tracks = new Map();
      rooms.set(roomId, tracks);
    }
    const entry = tracks.get(trackId);
    if (entry && entry.pausedAt !== null) {
      entry.startedAt += now - entry.pausedAt;
      entry.pausedAt = null;
      return;
    }
    tracks.set(trackId, { ...track, startedAt: now, pausedAt: null });
  }

  static pause(roomId: string, trackId: string, now = Date.now()): boolean {
    const entry = liveTracks(roomId, now)?.get(trackId);
    if (!entry || entry.pausedAt !== null) return false;
    entry.pausedAt = now;
    return true;
  }

  static seek(roomId: string, trackId: string, position: number, now = Date.now()): boolean {
    const entry = liveTracks(roomId, now)?.get(trackId);
    if (!entry) return false;
    entry.startedAt = (entry.pausedAt ?? now) - position * 1000;
    return true;
  }

  static stop(roomId: string, trackId: string): boolean {
    return rooms.get(roomId)?.delete(trackId) ?? false;
  }

  static stopAll(roomId: string): boolean {
    const hadTracks = !!rooms.get(roomId)?.size;
    rooms.delete(roomId);
    return hadTracks;
  }

  static update(
    roomId: string,
    trackId: string,
    settings: Partial<AudioTrackPlayback>,
    now = Date.now(),
  ): boolean {
    const entry = liveTracks(roomId, now)?.get(trackId);
    if (!entry) return false;
    if (entry.loop && settings.loop === false && entry.duration) {
      const finishedLoops = Math.floor(elapsed(entry, now) / entry.duration);
      entry.startedAt += finishedLoops * entry.duration * 1000;
    }
    Object.assign(entry, settings);
    return true;
  }

  static snapshot(roomId: string, now = Date.now()): AudioPlayback[] {
    return [...(liveTracks(roomId, now) ?? [])].map(([trackId, entry]) => ({
      trackId,
      volume: entry.volume,
      loop: entry.loop,
      paused: entry.pausedAt !== null,
      position: elapsed(entry, now),
    }));
  }
}
