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

export type SceneAudioTrack = AudioSettings & { trackId: string };

/** Each scene plays its own copy of a track; without a scene it plays for the whole room. */
export type AudioTarget = { trackId: string; sceneId: string | null };

export const audioKey = ({ trackId, sceneId }: AudioTarget) =>
  sceneId ? `${sceneId}/${trackId}` : trackId;

export type AudioPlayback = AudioSettings & AudioTarget & { paused: boolean; position: number };

export type AudioAction =
  | ['play', trackId: string]
  | ['playOnce', trackId: string]
  | ['pause', trackId: string]
  | ['stop', trackId: string]
  | ['seek', trackId: string, position: number]
  | ['stopAll'];
