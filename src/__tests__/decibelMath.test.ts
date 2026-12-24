import { describe, expect, it } from 'vitest';
import {
  classifyDecibelTier,
  rmsToDbfs,
  rmsToDisplayDecibels,
} from '../systems/audio/decibelMath';

describe('Decibel conversion & expression intensity tiers', () => {
  it('converts RMS amplitude to dBFS logarithmically and clamps silence to -100 dBFS', () => {
    expect(rmsToDbfs(0)).toBe(-100);
    expect(rmsToDbfs(1e-7)).toBe(-100);
    expect(rmsToDbfs(0.5)).toBeCloseTo(-6.02, 1);
    expect(rmsToDbfs(1.0)).toBeCloseTo(0, 4);
  });

  it('maps RMS + cabin noise floor into monotonic 30-110 dB display scale', () => {
    const silenceDb = rmsToDisplayDecibels(0, 0.015);
    const floorDb = rmsToDisplayDecibels(0.015, 0.015);
    const speechDb = rmsToDisplayDecibels(0.08, 0.015);
    const shoutDb = rmsToDisplayDecibels(0.5, 0.015);
    const maxDb = rmsToDisplayDecibels(1.0, 0.015);

    expect(silenceDb).toBe(30);
    expect(floorDb).toBeCloseTo(42, 0);
    expect(speechDb).toBeGreaterThan(60);
    expect(speechDb).toBeLessThan(80);
    expect(shoutDb).toBeGreaterThan(95);
    expect(maxDb).toBe(110);
  });

  it('classifies decibel readings into calm, talk, shout, and burst tiers', () => {
    expect(classifyDecibelTier(35).tier).toBe('calm');
    expect(classifyDecibelTier(58).tier).toBe('talk');
    expect(classifyDecibelTier(78).tier).toBe('shout');
    expect(classifyDecibelTier(95).tier).toBe('burst');
  });
});
