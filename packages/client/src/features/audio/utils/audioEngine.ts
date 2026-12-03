import { fetchAudioResponse } from '@client/api/audio';
import { audioKey, type AudioPlayback } from '@fumblevtt/shared';
import { type AudioOutput, useAudioOutputStore } from '@client/stores/audioOutput';
import { claimAudioOutput } from './outputLock';
import { isOutOfSync, isPlaying, targetPosition } from './playback';

const SYNC_TOLERANCE = 0.75;
const FADE_OUT_SECONDS = 0.6;
const GAIN_SMOOTHING = 0.05;
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'keydown'] as const;
export const DECODED_AUDIO_BUDGET_BYTES = 512 * 1024 * 1024;

type Channel = {
  playback: AudioPlayback;
  receivedAt: number;
  gain: GainNode;
  buffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  startedAt: number;
  ended: boolean;
  failed: boolean;
};

type CachedBuffer = { buffer: AudioBuffer; usedAt: number };

export type AudioTrackStatus = {
  paused: boolean;
  ended: boolean;
  failed: boolean;
  /** Of this playback: a track played once does not loop, whatever its setting. */
  loop: boolean;
  /** The scene it plays in; null when played for the whole room. */
  sceneId: string | null;
};

export type AudioEngineState = {
  blocked: boolean;
  elsewhere: boolean;
  /** By audioKey: each scene plays its own copy of a track. */
  tracks: Readonly<Record<string, AudioTrackStatus>>;
};

const outputGain = ({ volume, muted }: AudioOutput) => (muted ? 0 : volume);

// Insecure origins have no Web Locks: every window plays there.
const hasLocks = 'locks' in navigator;

const bytesOf = (buffer: AudioBuffer) =>
  buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;

export class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private stopFollowingOutput: (() => void) | null = null;
  private output: ReturnType<typeof claimAudioOutput> | null = null;
  private playsHere = !hasLocks;
  private readonly channels = new Map<string, Channel>();
  private readonly buffers = new Map<string, CachedBuffer>();
  private readonly decoding = new Map<string, Promise<AudioBuffer>>();
  private readonly listeners = new Set<() => void>();
  private state: AudioEngineState = { blocked: false, elsewhere: false, tracks: {} };
  private awaitingGesture = false;
  private sceneId: string | null = null;

  constructor(private readonly roomId: string) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = () => this.state;

  getTiming(key: string, knownDuration: number | null) {
    const channel = this.channels.get(key);
    if (!channel) return null;
    const duration = channel.buffer?.duration ?? knownDuration;
    if (!duration) return null;
    const elapsed = (performance.now() - channel.receivedAt) / 1000;
    return { position: targetPosition(channel.playback, elapsed, duration).position, duration };
  }

  apply(playback: readonly AudioPlayback[]) {
    const receivedAt = performance.now();
    const current = new Set(playback.map(audioKey));
    for (const [key, channel] of this.channels) {
      if (!current.has(key)) this.release(key, channel, true);
    }
    for (const item of playback) {
      const channel = this.channels.get(audioKey(item));
      if (channel) {
        const retry = channel.failed;
        channel.playback = item;
        channel.receivedAt = receivedAt;
        channel.ended = false;
        channel.failed = false;
        if (retry) void this.load(channel);
      }
      this.align(channel ?? this.open(item, receivedAt));
    }
    this.publish();
  }

  /** Tracks of other scenes keep playing, muted, so they stay in sync. */
  setScene(sceneId: string | null) {
    this.sceneId = sceneId;
    this.updateGains();
  }

  unlock = () => {
    void this.context?.resume().then(() => this.realign());
  };

  playHere = () => {
    this.output?.playHere();
    this.unlock();
  };

  dispose() {
    for (const [key, channel] of this.channels) this.release(key, channel, false);
    this.stopFollowingOutput?.();
    this.stopFollowingOutput = null;
    this.output?.release();
    this.output = null;
    this.playsHere = !hasLocks;
    void this.context?.close();
    this.context = null;
    this.master = null;
    this.buffers.clear();
    this.decoding.clear();
    this.publish();
  }

  private audioGraph() {
    if (this.context && this.master) return { context: this.context, master: this.master };
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = this.masterGain();
    master.connect(context.destination);
    context.addEventListener('statechange', () => this.realign());
    this.stopFollowingOutput = useAudioOutputStore.subscribe(() =>
      this.setGain(master, this.masterGain()),
    );
    // Muted rather than stopped while another window plays, so taking over is seamless.
    if (hasLocks) {
      this.output = claimAudioOutput(navigator.locks, `audio-output:${this.roomId}`, (here) => {
        this.playsHere = here;
        this.setGain(master, this.masterGain());
        this.publish();
      });
    }
    this.context = context;
    this.master = master;
    return { context, master };
  }

  /** A track the scene plays itself is not heard a second time from the room. */
  private audibleVolume({ trackId, sceneId, volume }: AudioPlayback) {
    if (sceneId) return sceneId === this.sceneId ? volume : 0;
    const own = this.channels.get(audioKey({ trackId, sceneId: this.sceneId }));
    return own?.playback.sceneId && isPlaying(this.statusOf(own)) ? 0 : volume;
  }

  private updateGains() {
    for (const channel of this.channels.values()) {
      this.setGain(channel.gain, this.audibleVolume(channel.playback));
    }
  }

  private statusOf({ playback, ended, failed }: Channel): AudioTrackStatus {
    const { paused, loop, sceneId } = playback;
    return { paused, ended, failed, loop, sceneId };
  }

  private masterGain() {
    return this.playsHere ? outputGain(useAudioOutputStore.getState()) : 0;
  }

  private realign() {
    for (const channel of this.channels.values()) this.align(channel);
    this.publish();
  }

  private open(playback: AudioPlayback, receivedAt: number): Channel {
    const { context, master } = this.audioGraph();
    const gain = context.createGain();
    gain.gain.value = this.audibleVolume(playback);
    gain.connect(master);
    const channel: Channel = {
      playback,
      receivedAt,
      gain,
      buffer: null,
      source: null,
      startedAt: 0,
      ended: false,
      failed: false,
    };
    this.channels.set(audioKey(playback), channel);
    void this.load(channel);
    return channel;
  }

  private async load(channel: Channel) {
    const { trackId } = channel.playback;
    const key = audioKey(channel.playback);
    try {
      const buffer = await this.decode(trackId);
      if (this.channels.get(key) !== channel) return;
      channel.buffer = buffer;
      channel.failed = false;
      this.align(channel);
      this.publish();
    } catch (error) {
      if (this.channels.get(key) !== channel) return;
      channel.failed = true;
      this.publish();
      console.error(`Failed to load audio track ${trackId}`, error);
    }
  }

  private decode(trackId: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(trackId);
    if (cached) {
      cached.usedAt = performance.now();
      return Promise.resolve(cached.buffer);
    }
    const pending = this.decoding.get(trackId);
    if (pending) return pending;

    const { context } = this.audioGraph();
    const decoding = this.fetchAudio(trackId)
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        this.buffers.set(trackId, { buffer, usedAt: performance.now() });
        this.enforceBudget();
        return buffer;
      })
      .finally(() => this.decoding.delete(trackId));
    this.decoding.set(trackId, decoding);
    return decoding;
  }

  private async fetchAudio(trackId: string): Promise<ArrayBuffer> {
    const response = await fetchAudioResponse(this.roomId, trackId);
    if (!response.ok) throw new Error(`Audio request failed (${response.status})`);
    return response.arrayBuffer();
  }

  private enforceBudget() {
    let total = 0;
    for (const { buffer } of this.buffers.values()) total += bytesOf(buffer);
    const used = new Set([...this.channels.values()].map(({ playback }) => playback.trackId));
    const idle = [...this.buffers]
      .filter(([trackId]) => !used.has(trackId))
      .toSorted(([, a], [, b]) => a.usedAt - b.usedAt);
    for (const [trackId, { buffer }] of idle) {
      if (total <= DECODED_AUDIO_BUDGET_BYTES) return;
      this.buffers.delete(trackId);
      total -= bytesOf(buffer);
    }
  }

  private align(channel: Channel) {
    const { buffer, playback } = channel;
    const { context } = this;
    if (!buffer || !context) return;

    const elapsed = (performance.now() - channel.receivedAt) / 1000;
    const target = targetPosition(playback, elapsed, buffer.duration);
    if (target.ended) {
      this.stopSource(channel);
      if (!channel.ended) {
        channel.ended = true;
        this.publish();
      }
      return;
    }
    if (playback.paused || context.state !== 'running') {
      this.stopSource(channel);
      return;
    }
    if (channel.source) {
      channel.source.loop = playback.loop;
      const playing = (context.currentTime - channel.startedAt) % buffer.duration;
      const sync = { duration: buffer.duration, loop: playback.loop, tolerance: SYNC_TOLERANCE };
      if (!isOutOfSync(playing, target.position, sync)) return;
    }
    this.startSource(channel, buffer, context, target.position);
  }

  private startSource(
    channel: Channel,
    buffer: AudioBuffer,
    context: AudioContext,
    position: number,
  ) {
    this.stopSource(channel);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = channel.playback.loop;
    source.connect(channel.gain);
    source.onended = () => {
      if (channel.source !== source) return;
      channel.source = null;
      channel.ended = true;
      this.publish();
    };
    const offset = Math.min(Math.max(0, position), buffer.duration);
    source.start(0, offset);
    channel.source = source;
    channel.startedAt = context.currentTime - offset;
  }

  private stopSource(channel: Channel) {
    const { source } = channel;
    if (!source) return;
    channel.source = null;
    source.onended = null;
    try {
      source.stop();
    } catch {
      return;
    } finally {
      source.disconnect();
    }
  }

  private release(key: string, channel: Channel, fade: boolean) {
    this.channels.delete(key);
    const stop = () => {
      this.stopSource(channel);
      channel.gain.disconnect();
      this.enforceBudget();
    };
    if (!fade || !this.context || !channel.source) {
      stop();
      return;
    }
    channel.gain.gain.setTargetAtTime(0, this.context.currentTime, FADE_OUT_SECONDS / 4);
    setTimeout(stop, FADE_OUT_SECONDS * 1000);
  }

  private setGain(gain: GainNode, value: number) {
    if (!this.context) return;
    gain.gain.setTargetAtTime(value, this.context.currentTime, GAIN_SMOOTHING);
  }

  private publish() {
    const channels = [...this.channels];
    const audible = channels.some(
      ([, channel]) => !channel.playback.paused && !channel.ended && !channel.failed,
    );
    const blocked = audible && this.playsHere && this.context?.state === 'suspended';
    this.state = {
      blocked,
      elsewhere: !!this.output && !this.playsHere,
      tracks: Object.fromEntries(channels.map(([key, channel]) => [key, this.statusOf(channel)])),
    };
    this.updateGains();
    this.awaitGesture(blocked);
    for (const listener of this.listeners) listener();
  }

  private awaitGesture(waiting: boolean) {
    if (waiting === this.awaitingGesture) return;
    this.awaitingGesture = waiting;
    for (const type of UNLOCK_EVENTS) {
      if (waiting) window.addEventListener(type, this.unlock, { capture: true });
      else window.removeEventListener(type, this.unlock, { capture: true });
    }
  }
}
