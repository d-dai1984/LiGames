import { useEffect, useRef, useState } from 'react';
import {
  classifyDecibelTier,
  microphoneEngine,
  PhoneMicSender,
  type MicCaptureMode,
  type MicStatus,
  type PhoneSenderSnapshot,
} from '../../foundation';

interface PhoneMicControllerProps {
  roomId: string;
}

const WAVE_SAMPLES = 32;

function isWeChatBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function PhoneMicController({ roomId }: PhoneMicControllerProps) {
  const senderRef = useRef<PhoneMicSender | null>(null);
  const waveScratchRef = useRef<Float32Array>(new Float32Array(WAVE_SAMPLES));
  const pulsingTestRef = useRef(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const [connSnap, setConnSnap] = useState<PhoneSenderSnapshot>({
    roomId,
    phoneId: '—',
    brokerStatus: 'connecting',
    activeBroker: null,
    lines: [],
    carPaired: false,
    rttMs: null,
    lastLineLabel: null,
    sentCount: 0,
  });
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micMode, setMicMode] = useState<MicCaptureMode>('raw-breath');
  const [micError, setMicError] = useState<string | null>(null);
  const [displayDb, setDisplayDb] = useState(30);
  const [peakDb, setPeakDb] = useState(30);
  const [localRms, setLocalRms] = useState(0);
  const [audioCtxState, setAudioCtxState] = useState<string>('idle');
  const [pitchHz, setPitchHz] = useState<number | null>(null);
  const [isPulsing, setIsPulsing] = useState(false);

  const inWeChat = isWeChatBrowser();

  useEffect(() => {
    const sender = new PhoneMicSender(roomId, (snap) => {
      setConnSnap(snap);
    });
    senderRef.current = sender;
    sender.start();

    return () => {
      sender.close();
      senderRef.current = null;
      microphoneEngine.stop();
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
    };
  }, [roomId]);

  useEffect(() => {
    let lastUiAt = 0;

    const timer = window.setInterval(() => {
      const sender = senderRef.current;
      const now = performance.now();

      if (pulsingTestRef.current) {
        const fakeWave: number[] = [];
        const t = now * 0.04;
        for (let i = 0; i < WAVE_SAMPLES; i += 1) {
          fakeWave.push(Math.round(Math.sin(t + i * 0.65) * 82));
        }
        const fakeDb = 96.4;
        sender?.sendMicFrame({
          db: fakeDb,
          dbfs: -3.8,
          rms: 0.64,
          norm: 0.96,
          pitchHz: 420,
          low: 0.72,
          mid: 0.94,
          high: 0.68,
          trig: true,
          wave: fakeWave,
        });
        setDisplayDb(fakeDb);
        setPeakDb((prev) => Math.max(prev, fakeDb));
        setPitchHz(420);
        return;
      }

      const sample = microphoneEngine.sample();
      const waveBuf = waveScratchRef.current;
      microphoneEngine.copyWaveform(waveBuf);

      const quantizedWave = new Array<number>(WAVE_SAMPLES);
      for (let i = 0; i < WAVE_SAMPLES; i += 1) {
        quantizedWave[i] = Math.max(-100, Math.min(100, Math.round(waveBuf[i] * 100)));
      }

      if (sample.source === 'mic' || sample.source === 'mock') {
        sender?.sendMicFrame({
          db: sample.displayDb,
          dbfs: Math.round(sample.dbfs * 10) / 10,
          rms: Math.round(sample.volume * 10000) / 10000,
          norm: Math.round(sample.normalizedVolume * 1000) / 1000,
          pitchHz: sample.pitchHz ? Math.round(sample.pitchHz) : null,
          low: Math.round(sample.lowBand * 100) / 100,
          mid: Math.round(sample.midBand * 100) / 100,
          high: Math.round(sample.highBand * 100) / 100,
          trig: sample.isTriggering,
          wave: quantizedWave,
        });
      }

      if (now - lastUiAt >= 80) {
        lastUiAt = now;
        const diag = microphoneEngine.getDiagnostics();
        setDisplayDb(sample.displayDb);
        setPeakDb((prev) => Math.max(prev, sample.displayDb));
        setLocalRms(sample.volume);
        setAudioCtxState(diag.audioContextState ?? 'idle');
        setPitchHz(sample.pitchHz ? Math.round(sample.pitchHz) : null);
      }
    }, 40);

    return () => window.clearInterval(timer);
  }, []);

  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Optional
    }
  };

  const handleToggleMic = async () => {
    if (micStatus === 'active') {
      microphoneEngine.stop();
      setMicStatus('idle');
      setMicError(null);
      return;
    }

    setMicStatus('starting');
    setMicError(null);
    const next = await microphoneEngine.start(micMode);
    setMicStatus(next);
    setMicError(microphoneEngine.getErrorMessage());
    if (next === 'active') {
      void requestWakeLock();
    }
  };

  const handleSwitchMode = async (mode: MicCaptureMode) => {
    setMicMode(mode);
    if (micStatus === 'active') {
      setMicStatus('starting');
      const next = await microphoneEngine.start(mode);
      setMicStatus(next);
      setMicError(microphoneEngine.getErrorMessage());
    }
  };

  const handlePulseStart = () => {
    microphoneEngine.resumeIfNeeded();
    pulsingTestRef.current = true;
    setIsPulsing(true);
  };

  const handlePulseEnd = () => {
    pulsingTestRef.current = false;
    setIsPulsing(false);
    senderRef.current?.sendMicFrame({
      db: 30,
      dbfs: -100,
      rms: 0,
      norm: 0,
      pitchHz: null,
      low: 0,
      mid: 0,
      high: 0,
      trig: false,
      wave: new Array<number>(WAVE_SAMPLES).fill(0),
    });
  };

  const tier = classifyDecibelTier(displayDb);
  const meterPct = Math.max(0, Math.min(100, ((displayDb - 30) / 80) * 100));

  return (
    <div
      className="pm-root"
      onPointerDown={() => microphoneEngine.resumeIfNeeded()}
    >
      <header className="pm-header">
        <div className="pm-brand">
          <span
            className="pm-dot"
            style={{ background: connSnap.carPaired ? '#10b981' : '#f59e0b' }}
          />
          <strong>无线喊麦手柄 v3</strong>
          <span className="pm-room-badge">#{roomId}</span>
        </div>
        <div className="pm-conn-status">
          {connSnap.carPaired ? (
            <span className="pm-ok">
              已连车机 {connSnap.rttMs !== null ? `· ${connSnap.rttMs}ms` : ''}
            </span>
          ) : connSnap.brokerStatus === 'connected' ? (
            <span className="pm-wait">线路已通 · 等车机</span>
          ) : (
            <span className="pm-wait">三线连接中...</span>
          )}
        </div>
      </header>

      {/* 3-line parallel mesh live indicator strip */}
      <div className="pm-lines-strip">
        {connSnap.lines.map((line) => (
          <span
            key={line.id}
            className={`line-pill ${line.status === 'connected' ? 'on' : ''}`}
          >
            <i />
            {line.label}
          </span>
        ))}
      </div>

      {inWeChat &&
        (micStatus === 'denied' ||
          micStatus === 'unsupported' ||
          micStatus === 'error') && (
          <div className="pm-wechat-banner">
            微信内置浏览器可能限制录音权限！请点右上角 <strong>···</strong>{' '}
            选择「<strong>在默认浏览器 / Safari 中打开</strong>」。
          </div>
        )}

      <main className="pm-main">
        <div
          className="pm-db-ring"
          style={{
            borderColor: tier.color,
            boxShadow: `0 0 ${Math.round(12 + meterPct * 0.4)}px ${tier.color}55`,
          }}
        >
          <span className="pm-db-val" style={{ color: tier.color }}>
            {displayDb.toFixed(1)}
          </span>
          <span className="pm-db-unit">dB · {tier.label}</span>
          <span className="pm-db-meta">
            峰值 {peakDb.toFixed(1)} dB {pitchHz ? `· ${pitchHz}Hz` : ''} · 发{' '}
            {connSnap.sentCount} 包
          </span>
        </div>

        <div className="pm-bar-track">
          <div
            className="pm-bar-fill"
            style={{ width: `${meterPct}%`, backgroundColor: tier.color }}
          />
        </div>

        <div className="pm-diag-strip">
          <span>麦状态: {micStatus}</span>
          <span>AudioCtx: {audioCtxState}</span>
          <span>本机RMS: {localRms.toFixed(4)}</span>
        </div>

        <button
          type="button"
          className={`pm-primary-btn ${micStatus === 'active' ? 'stop' : 'start'}`}
          onClick={() => void handleToggleMic()}
        >
          {micStatus === 'active'
            ? '⏹ 停止无线喊麦'
            : micStatus === 'starting'
              ? '正在请求手机麦克风...'
              : '🎙️ 开启手机麦克风当无线喊麦器'}
        </button>

        <div className="pm-mode-row">
          <button
            type="button"
            className={`pm-mode-btn ${micMode === 'raw-breath' ? 'active' : ''}`}
            onClick={() => void handleSwitchMode('raw-breath')}
          >
            吹气/呐喊 (关降噪)
          </button>
          <button
            type="button"
            className={`pm-mode-btn ${micMode === 'voice-clean' ? 'active' : ''}`}
            onClick={() => void handleSwitchMode('voice-clean')}
          >
            人声模式 (开降噪)
          </button>
        </div>

        {micError && <div className="pm-error-box">{micError}</div>}

        <button
          type="button"
          className={`pm-pulse-btn ${isPulsing ? 'active' : ''}`}
          onPointerDown={handlePulseStart}
          onPointerUp={handlePulseEnd}
          onPointerLeave={handlePulseEnd}
          onPointerCancel={handlePulseEnd}
        >
          {isPulsing
            ? '🔥 正在向车机狂喷 96 dB 测试声波！'
            : '🔥 按住测试 96 dB 狂吼信号（免开麦秒测三线）'}
        </button>

        <p className="pm-tip">
          {connSnap.lastLineLabel
            ? `当前最快通路：${connSnap.lastLineLabel}。保持本页亮屏对着手机吼，车机大屏会同步跳动！`
            : '三线全并发（443穿透 + 国内EMQX + 全球EMQX），任一亮绿灯即可实时互通。'}
        </p>
      </main>
    </div>
  );
}
