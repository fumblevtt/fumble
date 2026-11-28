import type { TreeEntry } from './tree';

export const MAX_AUDIO_FILE_SIZE = 30 * 1024 * 1024;

export type AudioSettings = {
  volume: number;
  loop: boolean;
};

export const WAVEFORM_BARS = 200;

export type AudioTrack = AudioSettings & {
  duration: number | null;
  peaks: number[] | null;
};

export type AudioLibraryEntry = TreeEntry & { track: AudioTrack | null };

export type AudioPlayback = AudioSettings & {
  trackId: string;
  paused: boolean;
  position: number;
  /** The scenes the track belongs to; none for room-wide tracks. */
  sceneIds?: string[];
};

export type AudioAction =
  | ['play', trackId: string]
  | ['playOnce', trackId: string]
  | ['pause', trackId: string]
  | ['stop', trackId: string]
  | ['seek', trackId: string, position: number]
  | ['stopAll'];
