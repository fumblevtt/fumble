import type { AudioPlayback } from '@fumblevtt/shared';
import type { AudioTrackStatus } from './audioEngine';

const isKnown = (duration: number) => Number.isFinite(duration) && duration > 0;

export function targetPosition(
  playback: AudioPlayback,
  secondsSinceReceived: number,
  duration: number,
): { position: number; ended: boolean } {
  const position = playback.position + (playback.paused ? 0 : secondsSinceReceived);
  if (!isKnown(duration)) return { position, ended: false };
  if (playback.loop) return { position: position % duration, ended: false };
  return position >= duration ? { position: duration, ended: true } : { position, ended: false };
}

export function isOutOfSync(
  current: number,
  target: number,
  { duration, loop, tolerance }: { duration: number; loop: boolean; tolerance: number },
): boolean {
  const distance = Math.abs(current - target);
  const shortest = loop && isKnown(duration) ? Math.min(distance, duration - distance) : distance;
  return shortest > tolerance;
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export const isPlaying = (status: AudioTrackStatus | undefined) =>
  !!status && !status.paused && !status.ended && !status.failed;
