import { describe, expect, it } from 'vitest';
import {
  classifyViewportLayout,
  getScreenPreset,
  SCREEN_PRESETS,
} from '../config/screenPresets';
import {
  clampFrameDelta,
  computeAdaptiveCameraFov,
  REF_ASPECT,
} from '../systems/viewport/cameraMath';
import {
  classifyTouchZone,
  MultiTouchManager,
} from '../systems/touch/MultiTouchManager';

describe('Li Auto screen presets & layout classification', () => {
  it('defines all 9 required presets covering car screens plus mobile portrait and landscape', () => {
    expect(SCREEN_PRESETS).toHaveLength(9);

    const panoFull = getScreenPreset('li-2026-panoramic-full');
    expect(panoFull.refreshRateHz).toBe(90);
    expect(panoFull.touchSampleRateHz).toBe(180);
    expect(panoFull.aspectRatio).toBeCloseTo(32 / 9, 2);
    expect(panoFull.isPanoramic).toBe(true);

    const lSeries = getScreenPreset('li-l-series-157');
    expect(lSeries.physicalWidth).toBe(2880);
    expect(lSeries.physicalHeight).toBe(1620);
    expect(lSeries.refreshRateHz).toBe(60);

    const liOneCenter = getScreenPreset('li-one-center-162');
    expect(liOneCenter.physicalWidth).toBe(2608);
    expect(liOneCenter.physicalHeight).toBe(720);
    expect(liOneCenter.defaultTier).toBe('low');
    expect(liOneCenter.aspectRatio).toBeCloseTo(3.622, 2);

    const liOnePass = getScreenPreset('li-one-passenger-123');
    expect(liOnePass.physicalWidth).toBe(1920);
    expect(liOnePass.physicalHeight).toBe(720);
    expect(liOnePass.aspectRatio).toBeCloseTo(8 / 3, 2);

    const mobilePortrait = getScreenPreset('mobile-portrait');
    expect(mobilePortrait.shortLabel).toBe('📱 手机竖屏');
    expect(mobilePortrait.logicalWidth).toBe(390);
    expect(mobilePortrait.logicalHeight).toBe(844);
    expect(mobilePortrait.physicalWidth).toBe(1170);
    expect(mobilePortrait.physicalHeight).toBe(2532);
    expect(mobilePortrait.aspectRatio).toBeCloseTo(390 / 844, 4);
    expect(mobilePortrait.defaultTier).toBe('medium');
    expect(mobilePortrait.isPanoramic).toBe(false);

    const mobileLandscape = getScreenPreset('mobile-landscape');
    expect(mobileLandscape.shortLabel).toBe('📱 手机横屏');
    expect(mobileLandscape.logicalWidth).toBe(844);
    expect(mobileLandscape.logicalHeight).toBe(390);
    expect(mobileLandscape.physicalWidth).toBe(2532);
    expect(mobileLandscape.physicalHeight).toBe(1170);
    expect(mobileLandscape.aspectRatio).toBeCloseTo(844 / 390, 4);
    expect(mobileLandscape.defaultTier).toBe('medium');
    expect(mobileLandscape.isPanoramic).toBe(false);
  });

  it('classifies panoramic, standard 16:9, and narrow split viewports accurately', () => {
    expect(classifyViewportLayout(6144, 1728)).toBe('ultrawide-panoramic');
    expect(classifyViewportLayout(2608, 720)).toBe('ultrawide-panoramic');
    expect(classifyViewportLayout(1920, 720)).toBe('ultrawide-panoramic');
    expect(classifyViewportLayout(2880, 1620)).toBe('standard-wide');
    expect(classifyViewportLayout(1000, 1000)).toBe('compact-split');
  });
});

describe('Hor+ / Vert+ adaptive panoramic camera math', () => {
  it('uses Hor+ mode for 16:9, 29" 6K 32:9, and Li ONE 3.62:1 without cropping vertical framing', () => {
    const base16x9 = computeAdaptiveCameraFov(REF_ASPECT, 45, 10);
    const pano32x9 = computeAdaptiveCameraFov(6144 / 1728, 45, 10);
    const liOne362 = computeAdaptiveCameraFov(2608 / 720, 45, 10);

    expect(base16x9.mode).toBe('hor-plus');
    expect(pano32x9.mode).toBe('hor-plus');
    expect(liOne362.mode).toBe('hor-plus');

    expect(pano32x9.verticalFovDeg).toBeCloseTo(45, 4);
    expect(liOne362.verticalFovDeg).toBeCloseTo(45, 4);

    // Core 16:9 safe width stays preserved while total visible width doubles on 32:9
    expect(pano32x9.safeCenterWidth).toBeCloseTo(base16x9.visibleWidth, 4);
    expect(pano32x9.visibleWidth).toBeCloseTo(base16x9.visibleWidth * 2, 3);
    expect(pano32x9.wingWidth).toBeGreaterThan(0);
    expect(liOne362.horizontalFovDeg).toBeGreaterThan(pano32x9.horizontalFovDeg);
  });

  it('switches to Vert+ mode on narrow split-screen windows (1:1) to keep core 16:9 width uncropped', () => {
    const base16x9 = computeAdaptiveCameraFov(REF_ASPECT, 45, 10);
    const squareSplit = computeAdaptiveCameraFov(1, 45, 10);

    expect(squareSplit.mode).toBe('vert-plus');
    expect(squareSplit.verticalFovDeg).toBeGreaterThan(45);
    expect(squareSplit.visibleWidth).toBeCloseTo(base16x9.visibleWidth, 4);
    expect(squareSplit.wingWidth).toBeCloseTo(0, 4);
  });

  it('clamps frame delta for 60Hz/90Hz stability and background resume safety', () => {
    expect(clampFrameDelta(1 / 90)).toBeCloseTo(1 / 90, 5);
    expect(clampFrameDelta(1 / 60)).toBeCloseTo(1 / 60, 5);
    expect(clampFrameDelta(0.42)).toBe(0.05);
    expect(clampFrameDelta(-0.1)).toBe(0);
  });
});

describe('Multi-touch panoramic driver/passenger zoning', () => {
  it('assigns left/right zones on panoramic screens and center on 16:9 screens', () => {
    expect(classifyTouchZone(0.25, 32 / 9)).toBe('driver-left');
    expect(classifyTouchZone(0.75, 32 / 9)).toBe('passenger-right');
    expect(classifyTouchZone(0.25, 16 / 9)).toBe('center');
  });

  it('tracks concurrent driver and passenger touches independently', () => {
    const manager = new MultiTouchManager();
    const rect = { left: 0, top: 0, width: 2560, height: 720 };

    manager.handlePointerDown({ pointerId: 1, clientX: 400, clientY: 360, timestampMs: 100 }, rect);
    manager.handlePointerDown({ pointerId: 2, clientX: 2100, clientY: 360, timestampMs: 110 }, rect);

    const counts = manager.getZoneCounts();
    expect(counts.total).toBe(2);
    expect(counts.driverLeft).toBe(1);
    expect(counts.passengerRight).toBe(1);

    manager.handlePointerUp(1);
    expect(manager.getZoneCounts().total).toBe(1);
    expect(manager.getZoneCounts().passengerRight).toBe(1);
  });
});
