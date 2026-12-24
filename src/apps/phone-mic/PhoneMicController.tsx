import { useEffect, useRef, useState } from 'react';
import {
  microphoneEngine,
  PhoneMicSender,
  type MicCaptureMode,
  type MicStatus,
  type PhoneSenderSnapshot,
} from '../../foundation';

interface PhoneMicControllerProps {
  roomId: string;
}

type RemoteAnimalOption = {
  id: 'marmot' | 'giraffe' | 'rabbit' | 'elephant' | 'monkey';
  emoji: string;
  label: string;
};

const REMOTE_ANIMALS: readonly RemoteAnimalOption[] = [
  { id: 'marmot', emoji: '🦫', label: '土拨鼠' },
  { id: 'giraffe', emoji: '🦒', label: '长颈鹿' },
  { id: 'rabbit', emoji: '🐰', label: '兔子' },
  { id: 'elephant', emoji: '🐘', label: '大象' },
  { id: 'monkey', emoji: '🐵', label: '猴子' },
] as const;

interface PhoneVocalStage {
  key: 'calm' | 'taunt' | 'lv1' | 'lv2' | 'lv3' | 'lv4';
  ringLabel: string;
  bannerText: string;
  color: string;
}

function getPhoneVocalStage(db: number): PhoneVocalStage {
  if (db >= 92) {
    return {
      key: 'lv4',
      ringLabel: '💥 Lv.4 破音暴走!',
      bannerText: '💥 Lv.4 破音暴走! 全场动物已失控!',
      color: '#FF6B35',
    };
  }
  if (db >= 80) {
    return {
      key: 'lv3',
      ringLabel: '😱 Lv.3 颜艺狂飙',
      bannerText: '😱 Lv.3 颜艺狂飙 — 再冲一把触发暴走!',
      color: '#FF6B35',
    };
  }
  if (db >= 69) {
    return {
      key: 'lv2',
      ringLabel: '😆 Lv.2 明显变形',
      bannerText: '😆 Lv.2 明显变形 — 音量很给力，继续吼!',
      color: '#F7C331',
    };
  }
  if (db >= 60) {
    return {
      key: 'lv1',
      ringLabel: '😮 Lv.1 刚惊动',
      bannerText: '😮 Lv.1 刚惊动 — 动物开始反应啦，再大点声!',
      color: '#88C417',
    };
  }
  if (db >= 44) {
    return {
      key: 'taunt',
      ringLabel: '😏 被动物鄙视中',
      bannerText: '😏 声音太小被动物鄙视啦！再用力吼！',
      color: '#A855F7',
    };
  }
  return {
    key: 'calm',
    ringLabel: '😌 乖巧待命',
    bannerText: '😌 对着手机大吼，看看谁定力最强！',
    color: '#3CCBE0',
  };
}

const WAVE_SAMPLES = 32;

function isWeChatBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

function PhoneCartoonBackdropSvg() {
  return (
    <svg
      className="pm-bg-scene"
      viewBox="0 0 430 932"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Sky Cyan */}
      <rect width="430" height="932" fill="#3CCBE0" />

      {/* Puffy Flat White Clouds */}
      <g fill="#FFFFFF" opacity="0.95">
        <circle cx="62" cy="78" r="28" />
        <circle cx="94" cy="70" r="36" />
        <circle cx="130" cy="80" r="26" />
        <rect x="34" y="80" width="122" height="28" rx="14" />

        <circle cx="332" cy="122" r="24" />
        <circle cx="364" cy="112" r="32" />
        <circle cx="398" cy="122" r="24" />
        <rect x="308" y="122" width="114" height="26" rx="13" />
      </g>

      {/* Rolling Grassy Bottom Hills */}
      <path
        d="M-30 660 Q140 578 300 638 T460 618 L460 960 L-30 960 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-30 730 Q180 658 340 718 T460 704 L460 960 L-30 960 Z"
        fill="#88C417"
      />
      <path
        d="M-30 820 Q210 778 460 828 L460 960 L-30 960 Z"
        fill="#73B512"
      />

      {/* Playful Grass Dots */}
      <circle cx="72" cy="744" r="5" fill="#DDF57A" />
      <circle cx="364" cy="702" r="6" fill="#F7C331" />
      <circle cx="318" cy="842" r="5" fill="#DDF57A" />
      <circle cx="110" cy="868" r="4" fill="#F7C331" />

      {/* Corner Dark-Green Tropical Leaves */}
      <g fill="#3E6B08" opacity="0.82">
        <ellipse cx="14" cy="898" rx="48" ry="22" transform="rotate(-34 14 898)" />
        <ellipse cx="52" cy="924" rx="42" ry="18" transform="rotate(-16 52 924)" />
        <ellipse cx="416" cy="898" rx="48" ry="22" transform="rotate(34 416 898)" />
        <ellipse cx="378" cy="924" rx="42" ry="18" transform="rotate(16 378 924)" />
      </g>
    </svg>
  );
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
  const [selectedAnimal, setSelectedAnimal] =
    useState<RemoteAnimalOption['id']>('marmot');
  const [animalToast, setAnimalToast] = useState<string | null>(null);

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

  const handleSelectAnimal = (animal: RemoteAnimalOption) => {
    microphoneEngine.resumeIfNeeded();
    setSelectedAnimal(animal.id);
    const sent = (
      senderRef.current as unknown as {
        sendAnimalCommand?: (a: string) => boolean;
      } | null
    )?.sendAnimalCommand?.(animal.id);
    setAnimalToast(
      sent
        ? `已遥控车机切换：${animal.emoji} ${animal.label}`
        : `已选中 ${animal.emoji} ${animal.label}（连接车机后同步）`,
    );
  };

  const vocalStage = getPhoneVocalStage(displayDb);
  const ringColor = vocalStage.color;
  const meterPct = Math.max(0, Math.min(100, ((displayDb - 30) / 80) * 100));

  return (
    <div
      className="pm-root"
      onPointerDown={() => microphoneEngine.resumeIfNeeded()}
    >
      <PhoneCartoonBackdropSvg />

      <div className="pm-content">
        <header className="pm-header">
          <div className="pm-brand">
            <span
              className="pm-dot"
              style={{ background: connSnap.carPaired ? '#88C417' : '#F7C331' }}
            />
            <strong>📢 掌上大喇叭手柄</strong>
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
          {/* Joyful Flat-Cartoon Decibel Ring */}
          <div
            className={`pm-db-ring ${vocalStage.key === 'lv4' ? 'is-burst' : ''}`}
            style={{
              borderColor: ringColor,
              boxShadow: `0 8px 0 #CFE8F6, 0 0 ${Math.round(10 + meterPct * 0.35)}px ${ringColor}66`,
            }}
          >
            <span
              className="pm-db-val"
              style={{ color: vocalStage.key === 'calm' ? '#3A2313' : ringColor }}
            >
              {displayDb.toFixed(1)}
            </span>
            <span className="pm-db-unit">dB · {vocalStage.ringLabel}</span>
            <span className="pm-db-meta">
              峰值 {peakDb.toFixed(1)} dB {pitchHz ? `· ${pitchHz}Hz` : ''} · 发{' '}
              {connSnap.sentCount} 包
            </span>
          </div>

          <div className="pm-bar-track">
            <div
              className="pm-bar-fill"
              style={{ width: `${meterPct}%`, backgroundColor: ringColor }}
            />
          </div>

          <div className={`pm-stage-banner is-${vocalStage.key}`}>
            {vocalStage.bannerText}
          </div>

          {/* 5-Animal Remote Switcher Bar for Back-Seat Passengers */}
          <section className="pm-animal-card" aria-label="遥控切换车机动物">
            <div className="pm-animal-header">
              <span>🐾 遥控切换大屏动物</span>
              {animalToast && <span className="pm-animal-toast">{animalToast}</span>}
            </div>
            <div className="pm-animal-grid pm-animal-grid-5">
              {REMOTE_ANIMALS.map((animal) => (
                <button
                  key={animal.id}
                  type="button"
                  className={`pm-animal-btn ${selectedAnimal === animal.id ? 'active' : ''}`}
                  onClick={() => handleSelectAnimal(animal)}
                >
                  <span className="pm-animal-emoji">{animal.emoji}</span>
                  <span className="pm-animal-label">{animal.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Primary Mic Button */}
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

          {/* Mic Capture Mode Row */}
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

          {/* 96 dB Hold-to-Test Pulse Button */}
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

          {/* Live Diagnostics Strip */}
          <div className="pm-diag-strip">
            <span>麦状态: {micStatus}</span>
            <span>AudioCtx: {audioCtxState}</span>
            <span>本机RMS: {localRms.toFixed(4)}</span>
          </div>

          <p className="pm-tip">
            {connSnap.lastLineLabel
              ? `当前最快通路：${connSnap.lastLineLabel}。保持本页亮屏对着手机吼，车机大屏会同步跳动！`
              : '三线全并发（443穿透 + 国内EMQX + 全球EMQX），任一亮绿灯即可实时互通。'}
          </p>
        </main>
      </div>
    </div>
  );
}
