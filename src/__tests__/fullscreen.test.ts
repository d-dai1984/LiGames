import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeFullscreenScaleMetrics,
  computeZooHudFullscreenMetrics,
  exitDocumentFullscreen,
  getIsFullscreenActive,
  getNativeFullscreenElement,
  isNativeFullscreenSupported,
  requestElementFullscreen,
  resetFallbackFullscreenForTests,
  subscribeFullscreenChange,
  toggleAppFullscreen,
} from '../utils/fullscreen';

describe('fullscreen utilities', () => {
  it('returns standard fullscreenElement or falls back to webkitFullscreenElement', () => {
    const standardEl = { id: 'std' } as unknown as Element;
    const webkitEl = { id: 'wk' } as unknown as Element;

    expect(
      getNativeFullscreenElement({
        fullscreenElement: standardEl,
        webkitFullscreenElement: webkitEl,
      } as unknown as Document),
    ).toBe(standardEl);

    expect(
      getNativeFullscreenElement({
        fullscreenElement: null,
        webkitFullscreenElement: webkitEl,
      } as unknown as Document),
    ).toBe(webkitEl);

    expect(
      getNativeFullscreenElement({
        fullscreenElement: null,
      } as unknown as Document),
    ).toBeNull();
  });

  it('detects standard and webkit fullscreen support accurately', () => {
    expect(
      isNativeFullscreenSupported({
        fullscreenEnabled: true,
        documentElement: { requestFullscreen: vi.fn() },
      } as unknown as Document),
    ).toBe(true);

    expect(
      isNativeFullscreenSupported({
        webkitFullscreenEnabled: true,
        documentElement: { webkitRequestFullscreen: vi.fn() },
      } as unknown as Document),
    ).toBe(true);

    expect(
      isNativeFullscreenSupported({
        fullscreenEnabled: false,
        documentElement: { requestFullscreen: vi.fn() },
      } as unknown as Document),
    ).toBe(false);

    expect(
      isNativeFullscreenSupported({
        documentElement: {},
      } as unknown as Document),
    ).toBe(false);
  });

  it('requests and exits fullscreen with standard API, webkit fallback, and safe error handling', async () => {
    const stdReq = vi.fn().mockResolvedValue(undefined);
    expect(
      await requestElementFullscreen({
        requestFullscreen: stdReq,
      } as unknown as HTMLElement),
    ).toBe(true);
    expect(stdReq).toHaveBeenCalledTimes(1);

    const wkReq = vi.fn().mockResolvedValue(undefined);
    expect(
      await requestElementFullscreen({
        webkitRequestFullscreen: wkReq,
      } as unknown as HTMLElement),
    ).toBe(true);
    expect(wkReq).toHaveBeenCalledTimes(1);

    const rejectReq = vi.fn().mockRejectedValue(new Error('blocked'));
    expect(
      await requestElementFullscreen({
        requestFullscreen: rejectReq,
      } as unknown as HTMLElement),
    ).toBe(false);

    expect(
      await requestElementFullscreen({} as unknown as HTMLElement),
    ).toBe(false);

    const stdExit = vi.fn().mockResolvedValue(undefined);
    expect(
      await exitDocumentFullscreen({
        fullscreenElement: {} as Element,
        exitFullscreen: stdExit,
      } as unknown as Document),
    ).toBe(true);
    expect(stdExit).toHaveBeenCalledTimes(1);

    const wkExit = vi.fn().mockResolvedValue(undefined);
    expect(
      await exitDocumentFullscreen({
        webkitFullscreenElement: {} as Element,
        webkitExitFullscreen: wkExit,
      } as unknown as Document),
    ).toBe(true);
    expect(wkExit).toHaveBeenCalledTimes(1);

    const rejectExit = vi.fn().mockRejectedValue(new Error('denied'));
    expect(
      await exitDocumentFullscreen({
        fullscreenElement: {} as Element,
        exitFullscreen: rejectExit,
      } as unknown as Document),
    ).toBe(false);
  });

  it('subscribes and unsubscribes both standard and webkit fullscreenchange events', () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const cb = vi.fn();

    const unsubscribe = subscribeFullscreenChange(cb, {
      addEventListener,
      removeEventListener,
    } as unknown as Document);

    expect(addEventListener).toHaveBeenCalledWith('fullscreenchange', cb);
    expect(addEventListener).toHaveBeenCalledWith('webkitfullscreenchange', cb);

    unsubscribe();

    expect(removeEventListener).toHaveBeenCalledWith('fullscreenchange', cb);
    expect(removeEventListener).toHaveBeenCalledWith(
      'webkitfullscreenchange',
      cb,
    );
  });
});

describe('computeFullscreenScaleMetrics', () => {
  it('scales proportionally on 3K car screens without overflowing viewport', () => {
    const k3 = computeFullscreenScaleMetrics(2880, 1620);
    expect(k3.scale).toBeCloseTo(1620 / 700, 3);
    expect(Math.round(k3.virtualWidth * k3.scale)).toBe(2880);
    expect(k3.virtualHeight).toBe(700);
    expect(Math.round(k3.virtualHeight * k3.scale)).toBeLessThanOrEqual(1620);

    const k2 = computeFullscreenScaleMetrics(2160, 1215);
    expect(k2.scale).toBeCloseTo(1215 / 700, 3);
    expect(Math.round(k2.virtualWidth * k2.scale)).toBe(2160);
    expect(k2.virtualHeight).toBe(700);
    expect(Math.round(k2.virtualHeight * k2.scale)).toBeLessThanOrEqual(1215);
  });

  it('scales proportionally on standard FullHD and laptop desktop screens', () => {
    const fhd = computeFullscreenScaleMetrics(1920, 1080);
    expect(fhd.scale).toBeCloseTo(1080 / 700, 3);
    expect(Math.round(fhd.virtualWidth * fhd.scale)).toBe(1920);
    expect(fhd.virtualHeight).toBe(700);

    const laptop = computeFullscreenScaleMetrics(1440, 900);
    expect(laptop.scale).toBeCloseTo(1.2, 3);
    expect(laptop.virtualWidth).toBe(1200);
    expect(laptop.virtualHeight).toBe(750);
  });

  it('bounds ultra-wide panoramic screens by height so content stays inside viewport', () => {
    const ultra = computeFullscreenScaleMetrics(3000, 840);
    expect(ultra.scale).toBeCloseTo(1.2, 3);
    expect(ultra.virtualWidth).toBe(2500);
    expect(ultra.virtualHeight).toBe(700);
  });

  it('keeps scale at 1 on mobile portrait and compact windows', () => {
    expect(computeFullscreenScaleMetrics(390, 844)).toEqual({
      scale: 1,
      virtualWidth: 390,
      virtualHeight: 844,
    });
    expect(computeFullscreenScaleMetrics(1024, 680)).toEqual({
      scale: 1,
      virtualWidth: 1024,
      virtualHeight: 680,
    });
  });
});

describe('toggleAppFullscreen & cross-view persistence', () => {
  afterEach(() => {
    resetFallbackFullscreenForTests();
  });

  it('enters and exits native fullscreen cleanly when supported', async () => {
    const mockDoc = {
      fullscreenElement: null as Element | null,
      documentElement: {} as HTMLElement,
      exitFullscreen: vi.fn(),
    };
    mockDoc.documentElement = {
      requestFullscreen: vi.fn().mockImplementation(async () => {
        mockDoc.fullscreenElement = mockDoc.documentElement;
      }),
    } as unknown as HTMLElement;
    mockDoc.exitFullscreen = vi.fn().mockImplementation(async () => {
      mockDoc.fullscreenElement = null;
    });

    const doc = mockDoc as unknown as Document;
    expect(getIsFullscreenActive(doc)).toBe(false);

    const entered = await toggleAppFullscreen(doc);
    expect(entered).toBe(true);
    expect(getIsFullscreenActive(doc)).toBe(true);
    expect(mockDoc.fullscreenElement).toBe(mockDoc.documentElement);

    const exited = await toggleAppFullscreen(doc);
    expect(exited).toBe(false);
    expect(getIsFullscreenActive(doc)).toBe(false);
    expect(mockDoc.fullscreenElement).toBeNull();
    expect(mockDoc.exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it('activates shared fallback fullscreen when requestFullscreen rejects or is missing, persisting across views until toggled off', async () => {
    const blockedDoc = {
      fullscreenElement: null,
      documentElement: {
        requestFullscreen: vi.fn().mockRejectedValue(new Error('blocked')),
      },
    } as unknown as Document;

    expect(getIsFullscreenActive(blockedDoc)).toBe(false);
    expect(await toggleAppFullscreen(blockedDoc)).toBe(true);
    expect(getIsFullscreenActive(blockedDoc)).toBe(true);
    // Persists across another consumer/view reading shared fullscreen state
    expect(getIsFullscreenActive(undefined)).toBe(true);

    expect(await toggleAppFullscreen(blockedDoc)).toBe(false);
    expect(getIsFullscreenActive(blockedDoc)).toBe(false);

    const unsupportedDoc = {
      fullscreenElement: null,
      documentElement: {},
    } as unknown as Document;

    expect(await toggleAppFullscreen(unsupportedDoc)).toBe(true);
    expect(getIsFullscreenActive(unsupportedDoc)).toBe(true);
    expect(await toggleAppFullscreen(unsupportedDoc)).toBe(false);
    expect(getIsFullscreenActive(unsupportedDoc)).toBe(false);
  });
});

describe('computeZooHudFullscreenMetrics', () => {
  it('keeps scale at 1 on 1120x880 car split-screen, 1440x810, and mobile portrait', () => {
    expect(computeZooHudFullscreenMetrics(1120, 880)).toEqual({
      scale: 1,
      virtualWidth: 1120,
      virtualHeight: 880,
    });
    expect(computeZooHudFullscreenMetrics(1440, 810)).toEqual({
      scale: 1,
      virtualWidth: 1440,
      virtualHeight: 810,
    });
    expect(computeZooHudFullscreenMetrics(390, 844)).toEqual({
      scale: 1,
      virtualWidth: 390,
      virtualHeight: 844,
    });
  });

  it('scales proportionally on 1920x1080 and 2880x1620 without overflowing viewport', () => {
    const fhd = computeZooHudFullscreenMetrics(1920, 1080);
    expect(fhd.scale).toBeCloseTo(1080 / 920, 3);
    expect(Math.round(fhd.virtualWidth * fhd.scale)).toBe(1920);
    expect(fhd.virtualHeight).toBe(920);
    expect(Math.round(fhd.virtualHeight * fhd.scale)).toBeLessThanOrEqual(1080);

    const k3 = computeZooHudFullscreenMetrics(2880, 1620);
    expect(k3.scale).toBeCloseTo(1620 / 920, 3);
    expect(Math.round(k3.virtualWidth * k3.scale)).toBe(2880);
    expect(k3.virtualHeight).toBe(920);
    expect(Math.round(k3.virtualHeight * k3.scale)).toBeLessThanOrEqual(1620);
  });
});
