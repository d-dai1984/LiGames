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

  it('maps RMS + cabin noise floor with power-1.4 expansion so soft talking stays in weak/taunt range', () => {
    const silenceDb = rmsToDisplayDecibels(0, 0.015);
    const floorDb = rmsToDisplayDecibels(0.015, 0.015);
    const softTalkDb = rmsToDisplayDecibels(0.05, 0.015);
    const raisedVoiceDb = rmsToDisplayDecibels(0.1, 0.015);
    const loudShoutDb = rmsToDisplayDecibels(0.25, 0.015);
    const roarDb = rmsToDisplayDecibels(0.5, 0.015);
    const maxDb = rmsToDisplayDecibels(1.0, 0.015);

    expect(silenceDb).toBe(30);
    expect(floorDb).toBeCloseTo(42, 0);
    expect(softTalkDb).toBeGreaterThanOrEqual(45);
    expect(softTalkDb).toBeLessThanOrEqual(60);
    expect(raisedVoiceDb).toBeGreaterThanOrEqual(62);
    expect(raisedVoiceDb).toBeLessThanOrEqual(74);
    expect(loudShoutDb).toBeGreaterThanOrEqual(75);
    expect(loudShoutDb).toBeLessThanOrEqual(88);
    expect(roarDb).toBeGreaterThanOrEqual(90);
    expect(maxDb).toBe(110);
  });

  it('classifies decibel readings into calm, talk, shout, and burst tiers', () => {
    expect(classifyDecibelTier(35).tier).toBe('calm');
    expect(classifyDecibelTier(58).tier).toBe('talk');
    expect(classifyDecibelTier(78).tier).toBe('shout');
    expect(classifyDecibelTier(95).tier).toBe('burst');
  });
});
