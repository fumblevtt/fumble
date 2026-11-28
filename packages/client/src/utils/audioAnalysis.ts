import { WAVEFORM_BARS } from '@fumblevtt/shared';

const SAMPLE_RATE = 8000;
const MAX_DURATION = 86_400;

export type AudioAnalysis = { duration: number; peaks: number[] };

export function waveformPeaks(channels: readonly Float32Array[], bars = WAVEFORM_BARS): number[] {
  const length = channels[0]?.length ?? 0;
  const loudest = Array.from({ length: bars }, (_, bar) => {
    const end = Math.floor(((bar + 1) * length) / bars);
    let peak = 0;
    for (const samples of channels) {
      for (let index = Math.floor((bar * length) / bars); index < end; index++) {
        peak = Math.max(peak, Math.abs(samples[index] ?? 0));
      }
    }
    return peak;
  });
  const highest = Math.max(0, ...loudest);
  return loudest.map((peak) => (highest ? Math.round((peak / highest) * 100) : 0));
}

export async function analyzeAudio(data: ArrayBuffer): Promise<AudioAnalysis | null> {
  try {
    const buffer = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data);
    if (!(buffer.duration > 0) || buffer.duration > MAX_DURATION) return null;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
      buffer.getChannelData(index),
    );
    return { duration: buffer.duration, peaks: waveformPeaks(channels) };
  } catch {
    return null;
  }
}
