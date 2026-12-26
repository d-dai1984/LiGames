import { describe, expect, it } from 'vitest';
import { shouldPlayCarChargeChime } from '../apps/voice-jump/audio/marimbaSynth';
import {
  computeParkourCameraTarget,
  sampleTutorialArcPoints,
} from '../apps/voice-jump/parkourEngine';
import { computeAdaptiveCameraFov } from '../systems/viewport/cameraMath';

describe('Voice Jump Stage helpers & anti-feedback marimba rules', () => {
  it('mutes car charge glissando when car local mic is active or >= 2 phones are connected', () => {
    // Solo touch / solo single phone without local car mic -> chime allowed
    expect(
      shouldPlayCarChargeChime({ localMicActive: false, connectedPhones: 0 }),
    ).toBe(true);
    expect(
      shouldPlayCarChargeChime({ localMicActive: false, connectedPhones: 1 }),
    ).toBe(true);

    // Local car mic active -> strictly muted to prevent acoustic feedback loop!
    expect(
      shouldPlayCarChargeChime({ localMicActive: true, connectedPhones: 0 }),
    ).toBe(false);
    expect(
      shouldPlayCarChargeChime({ localMicActive: true, connectedPhones: 1 }),
    ).toBe(false);

    // 2+ phones connected in same cabin -> strictly muted to prevent cross-phone pickup!
    expect(
      shouldPlayCarChargeChime({ localMicActive: false, connectedPhones: 2 }),
    ).toBe(false);
    expect(
      shouldPlayCarChargeChime({ localMicActive: false, connectedPhones: 4 }),
    ).toBe(false);
  });

  it('frames leader and an 8.4m max forward block cleanly inside 16:9 FOV across solo and spread-out multiplayer', () => {
    const solo = computeParkourCameraTarget(20, 20, 1);
    const soloMetrics = computeAdaptiveCameraFov(16 / 9, 45, solo.camZ);
    const soloRightEdge = solo.camX + soloMetrics.visibleWidth * 0.5;
    // Leader at 20m + max 8.4m gap + 1.25m block half-width = 29.65m must stay in frame
    expect(soloRightEdge).toBeGreaterThanOrEqual(29.65);

    const spread = computeParkourCameraTarget(30, 20, 2);
    const spreadMetrics = computeAdaptiveCameraFov(16 / 9, 45, spread.camZ);
    const spreadLeftEdge = spread.camX - spreadMetrics.visibleWidth * 0.5;
    const spreadRightEdge = spread.camX + spreadMetrics.visibleWidth * 0.5;
    // Both trailing player at 20m (-10m lag) AND forward block at 39.65m stay inside 16:9!
    expect(spreadLeftEdge).toBeLessThanOrEqual(20);
    expect(spreadRightEdge).toBeGreaterThanOrEqual(39.65);
  });

  it('samples smooth tutorial parabolic arc points from startX to startX + distance', () => {
    const pts = sampleTutorialArcPoints(5.0, 4.4, 12);
    expect(pts).toHaveLength(13);
    expect(pts[0]).toEqual({ x: 5.0, y: 0 });
    expect(pts[12].x).toBeCloseTo(9.4, 4);
    expect(pts[12].y).toBeCloseTo(0, 4);
    expect(pts[6].y).toBeGreaterThan(2.0);
  });
});
