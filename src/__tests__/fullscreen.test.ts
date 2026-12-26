import { describe, expect, it, vi } from 'vitest';
import {
  exitDocumentFullscreen,
  getNativeFullscreenElement,
  isNativeFullscreenSupported,
  requestElementFullscreen,
  subscribeFullscreenChange,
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
