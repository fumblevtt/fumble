import { describe, expect, test } from 'bun:test';
import { waveformPeaks } from './audioAnalysis';

describe('waveformPeaks', () => {
  test('takes the loudest sample of each bar across channels, scaled to 100', () => {
    const left = new Float32Array([0.1, -0.2, 0.05, 0.1, 0, 0, -0.4, 0.2]);
    const right = new Float32Array([0, 0.3, 0, 0, 0, 0.1, 0, 0]);
    expect(waveformPeaks([left, right], 4)).toEqual([75, 25, 25, 100]);
  });

  test('stays flat for silence and for empty audio', () => {
    expect(waveformPeaks([new Float32Array(6)], 3)).toEqual([0, 0, 0]);
    expect(waveformPeaks([], 2)).toEqual([0, 0]);
  });
});
