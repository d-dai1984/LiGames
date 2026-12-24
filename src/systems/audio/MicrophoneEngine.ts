import {
  computeBandEnergies,
  computeRmsVolume,
  detectAutocorrelationPitch,
  normalizeAboveNoiseFloor,
} from './audioMath';
import { rmsToDbfs, rmsToDisplayDecibels } from './decibelMath';
import type { RemoteMicPacket } from './RemoteMicBridge';

export type MicCaptureMode = 'raw-breath' | 'voice-clean';

export type MicStatus =
  | 'idle'
  | 'starting'
  | 'active'
  | 'denied'
  | 'unsupported'
  | 'insecure-context'
  | 'error';

export type AudioSourceKind = 'mic' | 'remote-phone' | 'mock' | 'idle';

export type PermissionApiState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unsupported'
  | 'unknown';

export interface MockMicState {
  enabled: boolean;
  volume: number;
  pitchHz: number;
}

export interface AudioTelemetryFrame {
  volume: number;
  normalizedVolume: number;
  peak: number;
  dbfs: number;
  displayDb: number;
  isTriggering: boolean;
  pitchHz: number | null;
  lowBand: number;
  midBand: number;
  highBand: number;
  source: AudioSourceKind;
  noiseFloor: number;
}

export interface MicDiagnosticEvent {
  time: string;
  message: string;
}

export interface AppliedAudioTrackSettings {
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  channelCount?: number;
  sampleRate?: number;
}

export interface MicDiagnosticsSnapshot {
  status: MicStatus;
  mode: MicCaptureMode;
  isSecureContext: boolean;
  protocol: string;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
  hasWebAudio: boolean;
  permissionApiState: PermissionApiState;
  requestLatencyMs: number | null;
  errorName: string | null;
  errorMessage: string | null;
  likelySilentWebViewBlock: boolean;
  sampleRate: number | null;
  audioContextState: string | null;
  trackLabel: string | null;
  trackReadyState: string | null;
  trackMuted: boolean;
  appliedSettings: AppliedAudioTrackSettings | null;
  inputDeviceCount: number | null;
  startedAtMs: number | null;
  activeDurationMs: number;
  hasNonZeroSignal: boolean;
  maxDisplayDb: number;
  interruptionCount: number;
  events: MicDiagnosticEvent[];
}

interface ExtendedAudioTrackSettings extends MediaTrackSettings {
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
}

const MAX_DIAGNOSTIC_EVENTS = 12;

function formatNowTime(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export interface RuntimePlatformInfo {
  isIPhone: boolean;
  isIOS: boolean;
  isWeChat: boolean;
  isAndroid: boolean;
  isMobilePhone: boolean;
}

export function detectRuntimePlatform(
  ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined'
    ? (navigator.maxTouchPoints ?? 0)
    : 0,
): RuntimePlatformInfo {
  const isIPhone = /iPhone/i.test(ua);
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh|MacIntel/i.test(ua) && maxTouchPoints > 1);
  const isWeChat = /MicroMessenger/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMobilePhone = isIOS || isAndroid || /Mobile/i.test(ua);
  return {
    isIPhone,
    isIOS,
    isWeChat,
    isAndroid,
    isMobilePhone,
  };
}

export function isContextResumable(state: string): boolean {
  return state === 'suspended' || state === 'interrupted';
}

export function createEmptyAudioTelemetry(): AudioTelemetryFrame {
  return {
    volume: 0,
    normalizedVolume: 0,
    peak: 0,
    dbfs: -100,
    displayDb: 30,
    isTriggering: false,
    pitchHz: null,
    lowBand: 0,
    midBand: 0,
    highBand: 0,
    source: 'idle',
    noiseFloor: 0.015,
  };
}

export class MicrophoneEngine {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentGain: GainNode | null = null;
  private mediaStream: MediaStream | null = null;
  private activeTrack: MediaStreamTrack | null = null;

  private timeDomainBuffer = new Float32Array(2048);
  private byteTimeBuffer = new Uint8Array(2048);
  private freqBuffer = new Uint8Array(1024);

  private mode: MicCaptureMode = 'raw-breath';
  private status: MicStatus = 'idle';
  private errorName: string | null = null;
  private errorMessage: string | null = null;
  private noiseFloor = 0.015;
  private sensitivity = 0.2;
  private triggerThreshold = 0.22;

  private smoothedVolume = 0;
  private peakVolume = 0;
  private maxDisplayDb = 30;
  private mockPhase = 0;
  private mockState: MockMicState = {
    enabled: false,
    volume: 0,
    pitchHz: 260,
  };

  // Remote phone-as-wireless-mic state
  private lastRemotePacketAtMs: number | null = null;
  private remoteFrame: AudioTelemetryFrame = createEmptyAudioTelemetry();
  private remoteWaveform = new Float32Array(32);

  // Diagnostic telemetry fields
  private permissionApiState: PermissionApiState = 'unknown';
  private requestLatencyMs: number | null = null;
  private likelySilentWebViewBlock = false;
  private trackLabel: string | null = null;
  private appliedSettings: AppliedAudioTrackSettings | null = null;
  private inputDeviceCount: number | null = null;
  private startedAtMs: number | null = null;
  private hasNonZeroSignal = false;
  private interruptionCount = 0;
  private events: MicDiagnosticEvent[] = [];

  private readonly latestFrame: AudioTelemetryFrame = createEmptyAudioTelemetry();

  private pushEvent(message: string): void {
    this.events = [
      { time: formatNowTime(), message },
      ...this.events,
    ].slice(0, MAX_DIAGNOSTIC_EVENTS);
  }

  getStatus(): MicStatus {
    return this.status;
  }

  getErrorMessage(): string | null {
    return this.errorMessage;
  }

  getMode(): MicCaptureMode {
    return this.mode;
  }

  getNoiseFloor(): number {
    return this.noiseFloor;
  }

  setNoiseFloor(floor: number): void {
    this.noiseFloor = Math.max(0.002, Math.min(0.4, floor));
  }

  resetPeakDb(): void {
    this.maxDisplayDb = 30;
    this.peakVolume = 0;
  }

  setMockInput(partial: Partial<MockMicState>): void {
    this.mockState = {
      ...this.mockState,
      ...partial,
    };
  }

  /**
   * Injects a real-time packet received from a paired phone wireless microphone controller.
   */
  ingestRemotePacket(pkt: RemoteMicPacket): void {
    this.lastRemotePacketAtMs = performance.now();
    this.remoteFrame.volume = Math.max(0, Math.min(1, pkt.rms));
    this.remoteFrame.normalizedVolume = Math.max(0, Math.min(1, pkt.norm));
    this.remoteFrame.dbfs = Math.max(-100, Math.min(0, pkt.dbfs));
    this.remoteFrame.displayDb = Math.max(30, Math.min(110, pkt.db));
    this.remoteFrame.isTriggering = Boolean(pkt.trig);
    this.remoteFrame.pitchHz = pkt.pitchHz;
    this.remoteFrame.lowBand = Math.max(0, Math.min(1, pkt.low));
    this.remoteFrame.midBand = Math.max(0, Math.min(1, pkt.mid));
    this.remoteFrame.highBand = Math.max(0, Math.min(1, pkt.high));
    this.remoteFrame.source = 'remote-phone';
    this.remoteFrame.noiseFloor = this.noiseFloor;

    if (this.remoteFrame.displayDb > this.maxDisplayDb) {
      this.maxDisplayDb = this.remoteFrame.displayDb;
    }

    if (Array.isArray(pkt.wave) && pkt.wave.length > 0) {
      const len = Math.min(this.remoteWaveform.length, pkt.wave.length);
      for (let i = 0; i < len; i += 1) {
        this.remoteWaveform[i] = Math.max(-1, Math.min(1, pkt.wave[i] / 100));
      }
    }
  }

  clearRemoteInput(): void {
    this.lastRemotePacketAtMs = null;
    this.remoteWaveform.fill(0);
  }

  async queryPermissionState(): Promise<PermissionApiState> {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      this.permissionApiState = 'unsupported';
      return this.permissionApiState;
    }
    try {
      const result = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      if (
        result.state === 'granted' ||
        result.state === 'denied' ||
        result.state === 'prompt'
      ) {
        this.permissionApiState = result.state;
      } else {
        this.permissionApiState = 'unknown';
      }
    } catch {
      this.permissionApiState = 'unsupported';
    }
    return this.permissionApiState;
  }

  getDiagnostics(): MicDiagnosticsSnapshot {
    const hasWindow = typeof window !== 'undefined';
    const hasNav = typeof navigator !== 'undefined';
    const hasWebAudio =
      hasWindow &&
      Boolean(
        window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext,
      );

    return {
      status: this.status,
      mode: this.mode,
      isSecureContext: hasWindow ? Boolean(window.isSecureContext) : false,
      protocol: hasWindow ? window.location.protocol : 'unknown',
      hasMediaDevices: hasNav ? Boolean(navigator.mediaDevices) : false,
      hasGetUserMedia: hasNav
        ? Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
        : false,
      hasWebAudio,
      permissionApiState: this.permissionApiState,
      requestLatencyMs: this.requestLatencyMs,
      errorName: this.errorName,
      errorMessage: this.errorMessage,
      likelySilentWebViewBlock: this.likelySilentWebViewBlock,
      sampleRate: this.audioContext ? this.audioContext.sampleRate : null,
      audioContextState: this.audioContext ? this.audioContext.state : null,
      trackLabel: this.trackLabel,
      trackReadyState: this.activeTrack ? this.activeTrack.readyState : null,
      trackMuted: this.activeTrack ? this.activeTrack.muted : false,
      appliedSettings: this.appliedSettings,
      inputDeviceCount: this.inputDeviceCount,
      startedAtMs: this.startedAtMs,
      activeDurationMs:
        this.status === 'active' && this.startedAtMs !== null
          ? Math.max(0, Math.round(performance.now() - this.startedAtMs))
          : 0,
      hasNonZeroSignal: this.hasNonZeroSignal,
      maxDisplayDb: this.maxDisplayDb,
      interruptionCount: this.interruptionCount,
      events: this.events,
    };
  }

  /**
   * Safe helper called from any mobile pointer/touch gesture to wake up a suspended or iOS-interrupted AudioContext.
   */
  resumeIfNeeded(): void {
    if (this.audioContext && isContextResumable(this.audioContext.state)) {
      void this.audioContext.resume().catch(() => undefined);
    }
  }

  async start(mode: MicCaptureMode = this.mode): Promise<MicStatus> {
    this.stop();
    this.mode = mode;
    this.errorName = null;
    this.errorMessage = null;
    this.likelySilentWebViewBlock = false;
    this.requestLatencyMs = null;
    this.hasNonZeroSignal = false;
    this.startedAtMs = null;

    if (typeof window === 'undefined') {
      this.status = 'unsupported';
      return this.status;
    }

    const platform = detectRuntimePlatform();

    if (!window.isSecureContext) {
      this.status = 'insecure-context';
      this.errorName = 'SecurityError';
      this.errorMessage =
        platform.isIOS || platform.isMobilePhone
          ? 'iPhone / 手机浏览器要求 HTTPS 安全链接才能启用麦克风（局域网 HTTP 会被系统拦截），请访问线上 HTTPS 页面或使用「按住试吼」体验。'
          : '当前非 HTTPS 安全上下文（例如局域网 HTTP 调试），浏览器禁止访问麦克风，请使用 HTTPS 或模拟麦克风。';
      this.pushEvent('拦截：非 HTTPS 安全上下文');
      return this.status;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.status = 'unsupported';
      this.errorName = 'NotSupportedError';
      this.errorMessage = platform.isWeChat
        ? '当前微信内置浏览器限制了网页麦克风接口，请点右上角「···」选择「在默认浏览器 / Safari 中打开」即可直接喊麦！'
        : '当前浏览器缺少 navigator.mediaDevices.getUserMedia 接口。';
      this.pushEvent('拦截：浏览器未暴露 getUserMedia 接口');
      return this.status;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) {
      this.status = 'unsupported';
      this.errorName = 'NotSupportedError';
      this.errorMessage = '浏览器缺少 Web AudioContext 支持。';
      this.pushEvent('失败：缺少 Web AudioContext');
      return this.status;
    }

    // CRITICAL for iOS Safari & mobile WKWebView:
    // Create and resume AudioContext + initiate getUserMedia SYNCHRONOUSLY inside the user click stack
    // BEFORE any `await` so the user activation token never expires.
    const priorPermState = this.permissionApiState;
    this.status = 'starting';
    const rawBreath = mode === 'raw-breath';
    const reqStart = performance.now();
    this.pushEvent(
      `发起拾音请求（${rawBreath ? '吹气直通/关降噪' : '人声/开降噪'}，同步手势激活）`,
    );

    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      void ctx.resume().catch(() => undefined);
    } catch {
      ctx = null;
    }

    const streamPromise = navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: !rawBreath,
          noiseSuppression: !rawBreath,
          autoGainControl: !rawBreath,
        },
        video: false,
      })
      .catch((constraintErr) => {
        const name = constraintErr instanceof Error ? constraintErr.name : '';
        if (
          name === 'NotAllowedError' ||
          name === 'PermissionDeniedError' ||
          name === 'NotFoundError'
        ) {
          throw constraintErr;
        }
        // Retry with most compatible constraint on phones that reject disabled DSP flags
        return navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
      });

    // Query permissions in background without blocking the user gesture
    void this.queryPermissionState();

    try {
      const stream = await streamPromise;
      this.requestLatencyMs = Math.round(performance.now() - reqStart);

      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtx();
      }
      if (isContextResumable(ctx.state)) {
        // Guard against iOS resume() hanging forever after permission sheet
        await Promise.race([
          ctx.resume().catch(() => undefined),
          new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
        ]);
      }

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = rawBreath ? 0.52 : 0.7;

      const sourceNode = ctx.createMediaStreamSource(stream);
      // Connect through a zero-gain node to destination to keep iOS WebKit pulling PCM frames
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      sourceNode.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(ctx.destination);

      const audioTrack = stream.getAudioTracks()[0] ?? null;
      this.mediaStream = stream;
      this.activeTrack = audioTrack;
      this.audioContext = ctx;
      this.analyser = analyser;
      this.sourceNode = sourceNode;
      this.silentGain = silentGain;
      this.timeDomainBuffer = new Float32Array(analyser.fftSize);
      this.byteTimeBuffer = new Uint8Array(analyser.fftSize);
      this.freqBuffer = new Uint8Array(analyser.frequencyBinCount);
      this.startedAtMs = performance.now();
      this.status = 'active';

      if (audioTrack) {
        this.trackLabel = audioTrack.label || '已授权（设备名被隐私隐藏）';
        const rawSettings = (
          typeof audioTrack.getSettings === 'function'
            ? audioTrack.getSettings()
            : {}
        ) as ExtendedAudioTrackSettings;
        this.appliedSettings = {
          echoCancellation: rawSettings.echoCancellation,
          noiseSuppression: rawSettings.noiseSuppression,
          autoGainControl: rawSettings.autoGainControl,
          channelCount: rawSettings.channelCount,
          sampleRate: rawSettings.sampleRate,
        };

        audioTrack.onmute = () => {
          this.interruptionCount += 1;
          this.pushEvent('音轨被系统静音 (track.mute) — 可能被理想同学或通话抢占');
        };
        audioTrack.onunmute = () => {
          this.pushEvent('音轨恢复 (track.unmute)');
        };
        audioTrack.onended = () => {
          this.interruptionCount += 1;
          this.pushEvent('音轨被系统终止 (track.ended) — 音频焦点丢失');
        };
      }

      const activeCtx = ctx;
      activeCtx.onstatechange = () => {
        if (this.status === 'active' && activeCtx.state !== 'running') {
          this.interruptionCount += 1;
          this.pushEvent(`AudioContext 状态切换为 ${activeCtx.state}`);
        } else if (this.status === 'active' && activeCtx.state === 'running') {
          this.pushEvent('AudioContext 恢复 running');
        }
      };

      this.pushEvent(
        `授权成功 (${this.requestLatencyMs}ms) · ${ctx.sampleRate}Hz · ${this.trackLabel ?? '未知音轨'}`,
      );

      // Query permission state & enumerate audio input devices after grant
      void this.queryPermissionState();
      if (navigator.mediaDevices.enumerateDevices) {
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const audioInputs = devices.filter((d) => d.kind === 'audioinput');
            this.inputDeviceCount = audioInputs.length;
            this.pushEvent(`检测到 ${audioInputs.length} 个音频输入设备`);
          })
          .catch(() => {
            this.inputDeviceCount = null;
          });
      }

      return this.status;
    } catch (err) {
      this.requestLatencyMs = Math.round(performance.now() - reqStart);
      const name = err instanceof Error ? err.name : 'UnknownError';
      const msg = err instanceof Error ? err.message : String(err);
      this.errorName = name;

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'denied';
        this.likelySilentWebViewBlock =
          !platform.isMobilePhone &&
          this.requestLatencyMs < 80 &&
          priorPermState !== 'denied';
        if (platform.isWeChat) {
          this.errorMessage =
            '微信内置浏览器拦截了麦克风权限，请点右上角「···」→「在 Safari / 默认浏览器中打开」后再点开麦！';
        } else if (platform.isIOS) {
          this.errorMessage =
            'iPhone 麦克风权限未开启：请点 Safari 地址栏左侧「大小 / 网站设置」→「麦克风」设为允许，或在系统「设置 → Safari浏览器 → 麦克风」中开启。';
        } else if (platform.isMobilePhone) {
          this.errorMessage =
            '手机浏览器麦克风权限被拒绝，请在浏览器地址栏网站权限或系统设置中允许访问麦克风。';
        } else {
          this.errorMessage = this.likelySilentWebViewBlock
            ? `麦克风在 ${this.requestLatencyMs}ms 内被瞬时拒绝（未弹授权框），高度疑似车机自带浏览器 WebView 原生层静默拦截了录音权限。`
            : '麦克风权限被拒绝，请在车机浏览器网站设置或系统隐私中允许麦克风。';
        }
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.status = 'error';
        this.errorMessage = '未检测到可用麦克风硬件（NotFoundError）。';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        this.status = 'error';
        this.errorMessage =
          '麦克风硬件当前被系统服务占用（如理想同学、蓝牙电话或 K 歌应用）。';
      } else {
        this.status = 'error';
        this.errorMessage = `拾音初始化失败 (${name})：${msg}`;
      }

      this.pushEvent(`失败 [${name}] (${this.requestLatencyMs}ms): ${msg}`);
      void this.queryPermissionState();
      this.stop(false);
      return this.status;
    }
  }

  stop(resetStatus = true): void {
    if (this.activeTrack) {
      this.activeTrack.onmute = null;
      this.activeTrack.onunmute = null;
      this.activeTrack.onended = null;
      this.activeTrack = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors on torn-down graph
      }
      this.sourceNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.analyser = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.silentGain = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      this.audioContext.onstatechange = null;
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    if (resetStatus) {
      if (this.status === 'active') {
        this.pushEvent('已手动停止收音');
      }
      this.status = 'idle';
      this.errorName = null;
      this.errorMessage = null;
      this.likelySilentWebViewBlock = false;
      this.startedAtMs = null;
    }
  }

  /**
   * Samples ambient in-cabin noise (road/AC/wind) over durationMs to adaptively raise the noise floor.
   */
  async calibrateNoiseFloor(durationMs = 800): Promise<number> {
    if (this.status !== 'active' || !this.analyser) {
      return this.noiseFloor;
    }

    const samples: number[] = [];
    const startedAt = performance.now();

    return new Promise<number>((resolve) => {
      const tick = () => {
        if (!this.analyser || this.status !== 'active') {
          resolve(this.noiseFloor);
          return;
        }
        this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
        samples.push(computeRmsVolume(this.timeDomainBuffer));

        if (performance.now() - startedAt < durationMs) {
          requestAnimationFrame(tick);
        } else {
          const avg =
            samples.reduce((sum, val) => sum + val, 0) / Math.max(1, samples.length);
          const calibrated = Math.max(0.008, Math.min(0.25, avg * 1.35 + 0.006));
          this.noiseFloor = calibrated;
          this.pushEvent(
            `完成车内底噪校准：RMS=${calibrated.toFixed(4)} (${Math.round(rmsToDbfs(calibrated))} dBFS)`,
          );
          resolve(calibrated);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  /**
   * Copies current time-domain PCM waveform into caller-provided buffer (zero allocation)
   * for real-time oscilloscope rendering.
   */
  copyWaveform(target: Float32Array): boolean {
    const outLen = target.length;
    if (outLen === 0) return false;

    if (this.mockState.enabled) {
      const amp = Math.max(0, Math.min(1, this.mockState.volume)) * 0.75;
      const cycles = Math.max(1.5, this.mockState.pitchHz / 95);
      this.mockPhase += 0.28;
      for (let i = 0; i < outLen; i += 1) {
        const theta = (i / outLen) * Math.PI * 2 * cycles + this.mockPhase;
        target[i] = Math.sin(theta) * amp;
      }
      return true;
    }

    if (this.status === 'active' && this.analyser) {
      const src = this.timeDomainBuffer;
      const srcLen = src.length;
      const step = srcLen / outLen;
      for (let i = 0; i < outLen; i += 1) {
        target[i] = src[Math.min(srcLen - 1, Math.floor(i * step))];
      }
      return true;
    }

    if (
      this.lastRemotePacketAtMs !== null &&
      performance.now() - this.lastRemotePacketAtMs < 650
    ) {
      const src = this.remoteWaveform;
      const maxSrcIdx = src.length - 1;
      for (let i = 0; i < outLen; i += 1) {
        const pos = (i / Math.max(1, outLen - 1)) * maxSrcIdx;
        const idx0 = Math.floor(pos);
        const idx1 = Math.min(maxSrcIdx, idx0 + 1);
        const frac = pos - idx0;
        target[i] = src[idx0] * (1 - frac) + src[idx1] * frac;
      }
      return true;
    }

    target.fill(0);
    return false;
  }

  /**
   * Zero-allocation per-frame audio telemetry sampler designed for 60Hz/90Hz loops.
   */
  sample(): AudioTelemetryFrame {
    const out = this.latestFrame;

    if (this.mockState.enabled) {
      const vol = Math.max(0, Math.min(1, this.mockState.volume));
      this.smoothedVolume = this.smoothedVolume * 0.65 + vol * 0.35;
      this.peakVolume = Math.max(this.smoothedVolume, this.peakVolume * 0.96);

      const syntheticRms = this.smoothedVolume * 0.65;
      const dbfs = rmsToDbfs(syntheticRms);
      const displayDb = rmsToDisplayDecibels(syntheticRms, this.noiseFloor);
      if (displayDb > this.maxDisplayDb) {
        this.maxDisplayDb = displayDb;
      }

      const pitchRatio = Math.max(0, Math.min(1, (this.mockState.pitchHz - 80) / 720));
      out.volume = syntheticRms;
      out.normalizedVolume = this.smoothedVolume;
      out.peak = this.peakVolume;
      out.dbfs = dbfs;
      out.displayDb = displayDb;
      out.isTriggering = this.smoothedVolume >= this.triggerThreshold;
      out.pitchHz = this.smoothedVolume > 0.05 ? this.mockState.pitchHz : null;
      out.lowBand = this.smoothedVolume * (1 - pitchRatio * 0.6);
      out.midBand = this.smoothedVolume * (0.5 + (1 - Math.abs(pitchRatio - 0.5)) * 0.5);
      out.highBand = this.smoothedVolume * (0.2 + pitchRatio * 0.8);
      out.source = 'mock';
      out.noiseFloor = this.noiseFloor;
      return out;
    }

    if (this.status === 'active' && this.analyser && this.audioContext) {
      if (isContextResumable(this.audioContext.state)) {
        void this.audioContext.resume().catch(() => undefined);
      }

      this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
      this.analyser.getByteFrequencyData(this.freqBuffer);

      let rms = computeRmsVolume(this.timeDomainBuffer);
      if (rms === 0 && typeof this.analyser.getByteTimeDomainData === 'function') {
        this.analyser.getByteTimeDomainData(this.byteTimeBuffer);
        for (let i = 0; i < this.byteTimeBuffer.length; i += 1) {
          this.timeDomainBuffer[i] = (this.byteTimeBuffer[i] - 128) / 128;
        }
        rms = computeRmsVolume(this.timeDomainBuffer);
      }

      if (!this.hasNonZeroSignal && rms > 0.0002) {
        this.hasNonZeroSignal = true;
        this.pushEvent(`首次检测到真实非零声波信号 (RMS=${rms.toFixed(4)})`);
      }

      const dbfs = rmsToDbfs(rms);
      const displayDb = rmsToDisplayDecibels(rms, this.noiseFloor);
      if (displayDb > this.maxDisplayDb) {
        this.maxDisplayDb = displayDb;
      }

      const norm = normalizeAboveNoiseFloor(rms, this.noiseFloor, this.sensitivity);
      this.smoothedVolume = this.smoothedVolume * 0.6 + norm * 0.4;
      this.peakVolume = Math.max(this.smoothedVolume, this.peakVolume * 0.97);

      const bands = computeBandEnergies(this.freqBuffer);
      const pitchHz =
        norm > 0.08
          ? detectAutocorrelationPitch(
              this.timeDomainBuffer,
              this.audioContext.sampleRate,
              Math.max(0.012, this.noiseFloor * 1.1),
            )
          : null;

      out.volume = rms;
      out.normalizedVolume = this.smoothedVolume;
      out.peak = this.peakVolume;
      out.dbfs = dbfs;
      out.displayDb = displayDb;
      out.isTriggering = this.smoothedVolume >= this.triggerThreshold;
      out.pitchHz = pitchHz;
      out.lowBand = bands.low;
      out.midBand = bands.mid;
      out.highBand = bands.high;
      out.source = 'mic';
      out.noiseFloor = this.noiseFloor;
      return out;
    }

    if (
      this.lastRemotePacketAtMs !== null &&
      performance.now() - this.lastRemotePacketAtMs < 650
    ) {
      const r = this.remoteFrame;
      this.smoothedVolume = this.smoothedVolume * 0.45 + r.normalizedVolume * 0.55;
      this.peakVolume = Math.max(this.smoothedVolume, this.peakVolume * 0.96);

      out.volume = r.volume;
      out.normalizedVolume = this.smoothedVolume;
      out.peak = this.peakVolume;
      out.dbfs = r.dbfs;
      out.displayDb = r.displayDb;
      out.isTriggering = r.isTriggering;
      out.pitchHz = r.pitchHz;
      out.lowBand = r.lowBand;
      out.midBand = r.midBand;
      out.highBand = r.highBand;
      out.source = 'remote-phone';
      out.noiseFloor = this.noiseFloor;
      return out;
    }

    this.smoothedVolume *= 0.85;
    this.peakVolume *= 0.94;
    out.volume = 0;
    out.normalizedVolume = this.smoothedVolume < 0.002 ? 0 : this.smoothedVolume;
    out.peak = this.peakVolume < 0.002 ? 0 : this.peakVolume;
    out.dbfs = -100;
    out.displayDb = 30;
    out.isTriggering = false;
    out.pitchHz = null;
    out.lowBand = 0;
    out.midBand = 0;
    out.highBand = 0;
    out.source = 'idle';
    out.noiseFloor = this.noiseFloor;
    return out;
  }
}

export const microphoneEngine = new MicrophoneEngine();
