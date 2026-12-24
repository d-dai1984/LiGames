import { describe, expect, it } from 'vitest';
import {
  computeBandEnergies,
  computeRmsVolume,
  detectAutocorrelationPitch,
  normalizeAboveNoiseFloor,
} from '../systems/audio/audioMath';

function createSineWave(
  freqHz: number,
  sampleRate: number,
  length: number,
  amplitude = 0.5,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
  }
  return buf;
}

describe('Web Audio cabin DSP math', () => {
  it('computes RMS volume accurately for silence and sine waves', () => {
    const silence = new Float32Array(1024);
    expect(computeRmsVolume(silence)).toBe(0);

    const sine = createSineWave(440, 48000, 2048, 0.5);
    // Theoretical RMS of sine wave with amplitude A is A / sqrt(2)
    expect(computeRmsVolume(sine)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });

  it('subtracts cabin noise floor and clamps normalized volume to [0, 1]', () => {
    expect(normalizeAboveNoiseFloor(0.01, 0.02, 0.2)).toBe(0);
    expect(normalizeAboveNoiseFloor(0.12, 0.02, 0.2)).toBeCloseTo(0.5, 4);
    expect(normalizeAboveNoiseFloor(0.9, 0.02, 0.2)).toBe(1);
  });

  it('detects 440Hz A4 pitch accurately and returns null on silence', () => {
    const sampleRate = 48000;
    const silence = new Float32Array(2048);
    expect(detectAutocorrelationPitch(silence, sampleRate)).toBeNull();

    const a4 = createSineWave(440, sampleRate, 2048, 0.4);
    const detected = detectAutocorrelationPitch(a4, sampleRate);
    expect(detected).not.toBeNull();
    expect(detected as number).toBeCloseTo(440, 0);
  });

  it('splits FFT spectrum into normalized low, mid, and high band energies', () => {
    const spectrum = new Uint8Array(100);
    spectrum.fill(255, 0, 12); // low
    spectrum.fill(128, 12, 45); // mid
    spectrum.fill(0, 45, 100); // high

    const bands = computeBandEnergies(spectrum);
    expect(bands.low).toBeCloseTo(1, 2);
    expect(bands.mid).toBeCloseTo(128 / 255, 2);
    expect(bands.high).toBe(0);
  });
});
