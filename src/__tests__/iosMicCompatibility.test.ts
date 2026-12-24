import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectRuntimePlatform,
  isContextResumable,
  MicrophoneEngine,
} from '../systems/audio/MicrophoneEngine';

const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IPADOS_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const IOS_WECHAT_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.47(0x18002f2f) NetType/WIFI Language/zh_CN';
const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const CAR_CHROMIUM_UA =
  'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

interface MockAudioContextInstance {
  state: string;
  sampleRate: number;
  destination: object;
  onstatechange: (() => void) | null;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  createAnalyser: ReturnType<typeof vi.fn>;
  createMediaStreamSource: ReturnType<typeof vi.fn>;
  createGain: ReturnType<typeof vi.fn>;
}

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'window',
);
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'navigator',
);

function stubBrowserEnv(opts: {
  ua: string;
  maxTouchPoints?: number;
  isSecureContext?: boolean;
  protocol?: string;
  getUserMedia?: ReturnType<typeof vi.fn>;
  webkitAudioContext?: unknown;
  audioContext?: unknown;
}): void {
  const winMock = {
    isSecureContext: opts.isSecureContext ?? true,
    location: { protocol: opts.protocol ?? 'https:' },
    AudioContext: opts.audioContext,
    webkitAudioContext: opts.webkitAudioContext,
    setTimeout: globalThis.setTimeout.bind(globalThis),
  };

  const navMock = {
    userAgent: opts.ua,
    maxTouchPoints: opts.maxTouchPoints ?? 5,
    mediaDevices: opts.getUserMedia
      ? {
          getUserMedia: opts.getUserMedia,
          enumerateDevices: vi.fn().mockResolvedValue([
            { kind: 'audioinput', deviceId: 'default', label: 'iPhone Mic' },
          ]),
        }
      : undefined,
  };

  Object.defineProperty(globalThis, 'window', {
    value: winMock,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: navMock,
    configurable: true,
    writable: true,
  });
}

function createMockWebKitAudioContext(initialState = 'suspended', sampleAmp = 0.28) {
  const instances: MockAudioContextInstance[] = [];

  class MockWebKitAudioContext {
    state = initialState;
    sampleRate = 48000;
    destination = {};
    onstatechange: (() => void) | null = null;

    resume = vi.fn().mockImplementation(async () => {
      this.state = 'running';
      this.onstatechange?.();
    });

    close = vi.fn().mockImplementation(async () => {
      this.state = 'closed';
    });

    createAnalyser = vi.fn().mockImplementation(() => ({
      fftSize: 2048,
      frequencyBinCount: 1024,
      smoothingTimeConstant: 0.5,
      connect: vi.fn(),
      disconnect: vi.fn(),
      getFloatTimeDomainData: vi.fn((buf: Float32Array) => {
        for (let i = 0; i < buf.length; i += 1) {
          buf[i] = Math.sin((i / 64) * Math.PI * 2) * sampleAmp;
        }
      }),
      getByteFrequencyData: vi.fn((buf: Uint8Array) => {
        buf.fill(96);
      }),
      getByteTimeDomainData: vi.fn((buf: Uint8Array) => {
        buf.fill(128);
      }),
    }));

    createMediaStreamSource = vi.fn().mockImplementation(() => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
    }));

    createGain = vi.fn().mockImplementation(() => ({
      gain: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }));

    constructor() {
      instances.push(this);
    }
  }

  return { MockWebKitAudioContext, instances };
}

function createMockStream(): MediaStream {
  const mockTrack = {
    label: 'iPhone 麦克风',
    readyState: 'live',
    muted: false,
    stop: vi.fn(),
    getSettings: () => ({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: 48000,
    }),
    onmute: null,
    onunmute: null,
    onended: null,
  };
  return {
    getAudioTracks: () => [mockTrack],
    getTracks: () => [mockTrack],
  } as unknown as MediaStream;
}

afterEach(() => {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
  } else {
    delete (globalThis as Record<string, unknown>).window;
  }

  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
  } else {
    delete (globalThis as Record<string, unknown>).navigator;
  }

  vi.restoreAllMocks();
});

describe('Runtime platform detection for iOS Safari / WeChat / Android / Car', () => {
  it('classifies iPhone Safari, iPadOS desktop UA, iOS WeChat, Android, and Car Chromium accurately', () => {
    expect(detectRuntimePlatform(IPHONE_SAFARI_UA, 5)).toEqual({
      isIPhone: true,
      isIOS: true,
      isWeChat: false,
      isAndroid: false,
      isMobilePhone: true,
    });

    expect(detectRuntimePlatform(IPADOS_DESKTOP_UA, 5)).toEqual({
      isIPhone: false,
      isIOS: true,
      isWeChat: false,
      isAndroid: false,
      isMobilePhone: true,
    });

    // Desktop macOS has maxTouchPoints = 0 -> NOT iOS / mobile
    expect(detectRuntimePlatform(IPADOS_DESKTOP_UA, 0)).toEqual({
      isIPhone: false,
      isIOS: false,
      isWeChat: false,
      isAndroid: false,
      isMobilePhone: false,
    });

    expect(detectRuntimePlatform(IOS_WECHAT_UA, 5)).toEqual({
      isIPhone: true,
      isIOS: true,
      isWeChat: true,
      isAndroid: false,
      isMobilePhone: true,
    });

    expect(detectRuntimePlatform(ANDROID_CHROME_UA, 5)).toEqual({
      isIPhone: false,
      isIOS: false,
      isWeChat: false,
      isAndroid: true,
      isMobilePhone: true,
    });

    expect(detectRuntimePlatform(CAR_CHROMIUM_UA, 10)).toEqual({
      isIPhone: false,
      isIOS: false,
      isWeChat: false,
      isAndroid: false,
      isMobilePhone: false,
    });

    expect(isContextResumable('suspended')).toBe(true);
    expect(isContextResumable('interrupted')).toBe(true);
    expect(isContextResumable('running')).toBe(false);
    expect(isContextResumable('closed')).toBe(false);
  });
});

describe('MicrophoneEngine iPhone / iOS Safari compatibility & recovery', () => {
  it('supports webkitAudioContext, DSP constraint fallback to { audio: true }, and live PCM sampling', async () => {
    const { MockWebKitAudioContext, instances } = createMockWebKitAudioContext(
      'suspended',
      0.3,
    );

    const overconstrained = new Error('DSP flags unsupported');
    overconstrained.name = 'OverconstrainedError';

    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(overconstrained)
      .mockResolvedValueOnce(createMockStream());

    stubBrowserEnv({
      ua: IPHONE_SAFARI_UA,
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia,
    });

    const engine = new MicrophoneEngine();
    const status = await engine.start('raw-breath');

    expect(status).toBe('active');
    expect(instances).toHaveLength(1);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: true,
      video: false,
    });

    const frame = engine.sample();
    expect(frame.source).toBe('mic');
    expect(frame.volume).toBeGreaterThan(0.15);
    expect(frame.displayDb).toBeGreaterThan(60);

    engine.stop();
  });

  it('recovers iOS WebKit interrupted AudioContext via resumeIfNeeded() and sample()', async () => {
    const { MockWebKitAudioContext, instances } = createMockWebKitAudioContext(
      'interrupted',
      0.22,
    );
    const getUserMedia = vi.fn().mockResolvedValue(createMockStream());

    stubBrowserEnv({
      ua: IPHONE_SAFARI_UA,
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia,
    });

    const engine = new MicrophoneEngine();
    const status = await engine.start('raw-breath');
    expect(status).toBe('active');
    const ctx = instances[0];
    expect(ctx.state).toBe('running');

    // Simulate iOS Siri / Control Center / lock screen switching AudioContext to 'interrupted'
    ctx.resume.mockClear();
    ctx.state = 'interrupted';
    engine.resumeIfNeeded();
    expect(ctx.resume).toHaveBeenCalledTimes(1);

    // Simulate second interruption recovered automatically inside sample()
    ctx.resume.mockClear();
    ctx.state = 'interrupted';
    const frame = engine.sample();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(frame.source).toBe('mic');

    engine.stop();
  });

  it('shows exact iPhone Safari site-settings guidance on NotAllowedError', async () => {
    const { MockWebKitAudioContext } = createMockWebKitAudioContext();
    const deniedErr = new Error('Permission denied');
    deniedErr.name = 'NotAllowedError';
    const getUserMedia = vi.fn().mockRejectedValue(deniedErr);

    stubBrowserEnv({
      ua: IPHONE_SAFARI_UA,
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia,
    });

    const engine = new MicrophoneEngine();
    const status = await engine.start('raw-breath');

    expect(status).toBe('denied');
    expect(engine.getErrorMessage()).toBe(
      'iPhone 麦克风权限未开启：请点 Safari 地址栏左侧「大小 / 网站设置」→「麦克风」设为允许，或在系统「设置 → Safari浏览器 → 麦克风」中开启。',
    );
    expect(engine.getDiagnostics().likelySilentWebViewBlock).toBe(false);
  });

  it('shows exact iOS WeChat guidance on NotAllowedError and missing getUserMedia', async () => {
    const { MockWebKitAudioContext } = createMockWebKitAudioContext();
    const deniedErr = new Error('WeChat blocked mic');
    deniedErr.name = 'NotAllowedError';

    stubBrowserEnv({
      ua: IOS_WECHAT_UA,
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia: vi.fn().mockRejectedValue(deniedErr),
    });

    const engine = new MicrophoneEngine();
    expect(await engine.start('raw-breath')).toBe('denied');
    expect(engine.getErrorMessage()).toBe(
      '微信内置浏览器拦截了麦克风权限，请点右上角「···」→「在 Safari / 默认浏览器中打开」后再点开麦！',
    );

    // Missing getUserMedia in WeChat WebView
    stubBrowserEnv({
      ua: IOS_WECHAT_UA,
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia: undefined,
    });

    expect(await engine.start('raw-breath')).toBe('unsupported');
    expect(engine.getErrorMessage()).toBe(
      '当前微信内置浏览器限制了网页麦克风接口，请点右上角「···」选择「在默认浏览器 / Safari 中打开」即可直接喊麦！',
    );
  });

  it('reports SecurityError with iPhone HTTPS guidance on non-HTTPS origins', async () => {
    const { MockWebKitAudioContext } = createMockWebKitAudioContext();
    stubBrowserEnv({
      ua: IPHONE_SAFARI_UA,
      isSecureContext: false,
      protocol: 'http:',
      webkitAudioContext: MockWebKitAudioContext,
      getUserMedia: vi.fn(),
    });

    const engine = new MicrophoneEngine();
    const status = await engine.start('raw-breath');

    expect(status).toBe('insecure-context');
    expect(engine.getDiagnostics().errorName).toBe('SecurityError');
    expect(engine.getErrorMessage()).toBe(
      'iPhone / 手机浏览器要求 HTTPS 安全链接才能启用麦克风（局域网 HTTP 会被系统拦截），请访问线上 HTTPS 页面或使用「按住试吼」体验。',
    );
  });
});
