import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { FullscreenToggleIcon } from '../../components/FullscreenToggleIcon';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  detectRuntimePlatform,
  getOrCreateRoomId,
  microphoneEngine,
  onRemoteAnimalCommand,
  rotateRoomId,
  transientAudio,
  useCockpitStore,
  type AudioSourceKind,
  type CarReceiverSnapshot,
} from '../../foundation';
import {
  computeZooHudFullscreenMetrics,
  useFullscreenMode,
} from '../../utils/fullscreen';
import { ZooCoverScreen } from './ZooCoverScreen';
import { ZooCanvasStage, type ChorusMode } from './scene/ZooCanvasStage';
import { createInitialZooSpringFrame, ZooSpringEngine } from './springEngine';
import {
  ANIMAL_LIST,
  EASTER_EGG_CATALOG,
  type AnimalId,
  type EasterEggId,
  type EscalationLevel,
  type ExpressionTier,
  type ZooSpringFrame,
} from './types';

export type ZooSessionPhase = 'cover' | 'starting' | 'playing';

/**
 * Gates live vocal/test dB input to quiet baseline (30 dB) until the player
 * actively clicks Start and transitions into 'playing'.
 */
export function resolveSessionEffectiveDb(
  phase: ZooSessionPhase,
  rawDb: number,
): number {
  return phase !== 'playing' ? 30 : rawDb;
}

const COVER_EXIT_DURATION_MS = 220;

interface ZooHudReadout {
  db: number;
  peakDb: number;
  burstCharge: number;
  isBursting: boolean;
  burstRemainingSec: number;
  tier: ExpressionTier;
  escalationLevel: EscalationLevel;
  tauntBubbleText: string | null;
  source: AudioSourceKind;
}

const EGG_STORAGE_KEY = 'li-zoo-discovered-eggs-v2';

const VALID_EGG_IDS = new Set<string>(EASTER_EGG_CATALOG.map((e) => e.id));

const SOURCE_SHORT_LABELS: Record<AudioSourceKind, string> = {
  'remote-phone': '手机麦',
  mic: '本机麦',
  mock: '模拟源',
  idle: '触控/待音',
};

const CHORUS_LABELS: Record<ChorusMode, string> = {
  auto: '👯 自动三宠',
  trio: '👯 三宠同台',
  solo: '🐾 单宠贴脸',
};

const CHORUS_COMPACT_LABELS: Record<ChorusMode, string> = {
  auto: '👯 自动',
  trio: '👯 三宠',
  solo: '🐾 单宠',
};

const NEXT_CHORUS_MODE: Record<ChorusMode, ChorusMode> = {
  auto: 'trio',
  trio: 'solo',
  solo: 'auto',
};

function getHudMoodLabel(
  tier: ExpressionTier,
  level: EscalationLevel,
): string {
  if (tier === 'burst' || level === 4) return '💥 Lv.4 破音暴走!';
  if (level === 3) return '😱 Lv.3 颜艺狂飙';
  if (level === 2) return '😆 Lv.2 明显变形';
  if (level === 1) return '😮 Lv.1 轻微惊动';
  if (tier === 'taunt') return '😏 太小声·挑衅中!';
  return '😌 乖巧贴脸';
}

function loadDiscoveredEggs(): EasterEggId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(EGG_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const unique: EasterEggId[] = [];
    for (const item of parsed) {
      if (
        typeof item === 'string' &&
        VALID_EGG_IDS.has(item) &&
        !unique.includes(item as EasterEggId)
      ) {
        unique.push(item as EasterEggId);
      }
    }
    return unique;
  } catch {
    return [];
  }
}

function saveDiscoveredEggs(eggs: readonly EasterEggId[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EGG_STORAGE_KEY, JSON.stringify(eggs));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function DecibelZooApp() {
  const setActiveAppId = useCockpitStore((s) => s.setActiveAppId);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const micMode = useCockpitStore((s) => s.micMode);
  const micError = useCockpitStore((s) => s.micError);
  const viewportWidth = useCockpitStore((s) => s.viewportWidth);
  const viewportHeight = useCockpitStore((s) => s.viewportHeight);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);

  const { isFullscreen, toggleFullscreen } = useFullscreenMode();
  const zooFsMetrics = useMemo(
    () => computeZooHudFullscreenMetrics(viewportWidth, viewportHeight),
    [viewportWidth, viewportHeight],
  );
  const platform = useMemo(() => detectRuntimePlatform(), []);

  const [sessionPhase, setSessionPhase] = useState<ZooSessionPhase>('cover');
  const sessionPhaseRef = useRef<ZooSessionPhase>('cover');
  sessionPhaseRef.current = sessionPhase;
  const startTimerRef = useRef<number | null>(null);

  const [animalId, setAnimalId] = useState<AnimalId>('marmot');
  const [chorusMode, setChorusMode] = useState<ChorusMode>('auto');
  const [roomId, setRoomId] = useState<string>(() => getOrCreateRoomId());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [eggModalOpen, setEggModalOpen] = useState<boolean>(false);
  const [discoveredEggs, setDiscoveredEggs] = useState<EasterEggId[]>(() =>
    loadDiscoveredEggs(),
  );
  const [eggToastText, setEggToastText] = useState<string | null>(null);
  const [comicBubbleText, setComicBubbleText] = useState<string | null>(null);

  const [receiverSnap, setReceiverSnap] = useState<CarReceiverSnapshot>({
    roomId,
    brokerStatus: 'connecting',
    activeBroker: null,
    lines: [],
    connectedPhones: 0,
    packetCount: 0,
    lastPhoneId: null,
    lastLineLabel: null,
    lastPacketAtMs: null,
    isReceivingLive: false,
  });

  const springEngineRef = useRef<ZooSpringEngine>(
    new ZooSpringEngine('marmot'),
  );
  const springFrameRef = useRef<ZooSpringFrame>(createInitialZooSpringFrame());
  const touchBoostRef = useRef<number>(0);
  const shoutHoldRef = useRef<boolean>(false);
  const shoutPressStartRef = useRef<number>(0);
  const manualTauntUntilRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);

  const [hud, setHud] = useState<ZooHudReadout>({
    db: 30,
    peakDb: 30,
    burstCharge: 0,
    isBursting: false,
    burstRemainingSec: 0,
    tier: 'calm',
    escalationLevel: 0,
    tauntBubbleText: null,
    source: 'idle',
  });

  const phoneJoinUrl = buildPhoneJoinUrl(roomId, 'decibel-zoo');

  // Sync active lead animal's differentiated vocal profile to spring engine
  useEffect(() => {
    springEngineRef.current.setAnimal(animalId);
  }, [animalId]);

  // Keep phone/tablet screen awake while actively shouting into local microphone
  useEffect(() => {
    if (micStatus !== 'active' || typeof navigator === 'undefined') {
      return;
    }
    let cancelled = false;
    let sentinel: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (
          type: 'screen',
        ) => Promise<{ release: () => Promise<void> }>;
      };
    };

    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((lock) => {
          if (cancelled) {
            void lock.release().catch(() => undefined);
          } else {
            sentinel = lock;
          }
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
    };
  }, [micStatus]);

  // Offline QR code data URL for the wireless phone mic modal
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(phoneJoinUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#3A2313', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [phoneJoinUrl]);

  // Wireless phone mic bridge: receives real-time dB packets from paired phones
  useEffect(() => {
    const receiver = new CarMicReceiver(
      roomId,
      (pkt) => {
        microphoneEngine.ingestRemotePacket(pkt);
      },
      (snap) => {
        setReceiverSnap(snap);
      },
    );
    receiver.start();

    let pollCount = 0;
    const broadcastZooState = () => {
      const snap = receiver.getSnapshot();
      receiver.broadcastRoomState({
        activeGame: 'decibel-zoo',
        phase: 'playing',
        connectedPhones: snap.connectedPhones,
        multiPhoneAntiCrosstalk: false,
        restartCooldownSec: 0,
        leaderDistanceM: 0,
        players: [],
      });
    };

    const pollTimer = window.setInterval(() => {
      setReceiverSnap(receiver.getSnapshot());
      pollCount += 1;
      if (pollCount % 2 === 1) {
        broadcastZooState();
      }
    }, 500);

    return () => {
      window.clearInterval(pollTimer);
      receiver.close();
    };
  }, [roomId]);

  // Remote animal switch commands sent from the phone megaphone controller (all 5 animals)
  useEffect(() => {
    return onRemoteAnimalCommand((remoteAnimal) => {
      setAnimalId(remoteAnimal);
    });
  }, []);

  // Cleanup discovery toast and cover-exit transition timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current);
      }
    };
  }, []);

  // 60Hz/90Hz frame loop: samples audio, steps differentiated spring physics, throttles HUD (~15Hz)
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    let lastHudSync = 0;
    let fpsFrames = 0;
    let fpsWindowStart = lastNow;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const sample = microphoneEngine.sample();
      transientAudio.volume = sample.volume;
      transientAudio.normalizedVolume = sample.normalizedVolume;
      transientAudio.peak = sample.peak;
      transientAudio.dbfs = sample.dbfs;
      transientAudio.displayDb = sample.displayDb;
      transientAudio.isTriggering = sample.isTriggering;
      transientAudio.pitchHz = sample.pitchHz;
      transientAudio.lowBand = sample.lowBand;
      transientAudio.midBand = sample.midBand;
      transientAudio.highBand = sample.highBand;
      transientAudio.source = sample.source;
      transientAudio.noiseFloor = sample.noiseFloor;

      let effectiveDb = sample.displayDb;
      if (shoutHoldRef.current) {
        const heldMs = now - shoutPressStartRef.current;
        if (heldMs < 350) {
          effectiveDb = Math.max(effectiveDb, 52);
        } else {
          // Smoothly ramp 52 -> 66 (Lv.1) -> 78 (Lv.2) -> 90 (Lv.3) -> 104 (Lv.4 Burst) over 2.2s
          const rampT = Math.min(1, (heldMs - 350) / 2200);
          const rampDb = 52 + rampT * 52;
          effectiveDb = Math.max(effectiveDb, rampDb);
        }
      } else if (manualTauntUntilRef.current > now) {
        effectiveDb = Math.max(effectiveDb, 52);
      }

      if (sessionPhaseRef.current !== 'playing') {
        effectiveDb = resolveSessionEffectiveDb(
          sessionPhaseRef.current,
          effectiveDb,
        );
        touchBoostRef.current = 0;
      }

      const nextFrame = springEngineRef.current.step({
        db: effectiveDb,
        touchBoost: touchBoostRef.current,
        dt,
      });
      springFrameRef.current = nextFrame;

      fpsFrames += 1;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 500) {
        const measuredFps = Math.round((fpsFrames * 1000) / fpsElapsed);
        const hz: 60 | 90 | 120 =
          measuredFps >= 105 ? 120 : measuredFps >= 75 ? 90 : 60;
        useCockpitStore.getState().setPerfTelemetry(measuredFps, hz);
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      if (now - lastHudSync >= 66) {
        lastHudSync = now;
        setHud({
          db: nextFrame.db,
          peakDb: nextFrame.peakDb,
          burstCharge: nextFrame.burstCharge,
          isBursting: nextFrame.isBursting,
          burstRemainingSec: nextFrame.burstRemainingSec,
          tier: nextFrame.tier,
          escalationLevel: nextFrame.escalationLevel,
          tauntBubbleText: nextFrame.tauntBubbleText,
          source: sample.source,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleTouchBoostChange = useCallback((boost: number) => {
    touchBoostRef.current = Math.max(0, Math.min(1, boost));
  }, []);

  const handleEasterEggDiscover = useCallback((eggId: EasterEggId) => {
    setDiscoveredEggs((prev) => {
      if (prev.includes(eggId)) {
        return prev;
      }
      const next = [...prev, eggId];
      saveDiscoveredEggs(next);

      const meta = EASTER_EGG_CATALOG.find((item) => item.id === eggId);
      if (meta) {
        setEggToastText(`🎉 发现隐藏彩蛋：${meta.emoji} ${meta.title}`);
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setEggToastText(null);
          toastTimerRef.current = null;
        }, 2600);
      }

      return next;
    });
  }, []);

  const handleComicBubbleChange = useCallback((text: string | null) => {
    setComicBubbleText(text);
  }, []);

  const handleResetEggs = () => {
    setDiscoveredEggs([]);
    saveDiscoveredEggs([]);
    setEggToastText(null);
  };

  const handleCycleChorusMode = () => {
    setChorusMode((prev) => NEXT_CHORUS_MODE[prev]);
  };

  const handleTestVocalDown = () => {
    manualTauntUntilRef.current = 0;
    shoutPressStartRef.current = performance.now();
    shoutHoldRef.current = true;
  };

  const handleTestVocalUp = () => {
    if (!shoutHoldRef.current) return;
    const heldMs = performance.now() - shoutPressStartRef.current;
    shoutHoldRef.current = false;
    if (heldMs < 350) {
      // Quick tap: inject 1.5s weak-voice 52 dB taunt preview
      manualTauntUntilRef.current = performance.now() + 1500;
      springEngineRef.current.triggerManualTaunt();
    }
  };

  const handleTestVocalCancel = () => {
    shoutHoldRef.current = false;
  };

  const handleToggleLocalMic = async () => {
    if (micStatus === 'starting') return;
    if (micStatus === 'active') {
      microphoneEngine.stop();
      setMicStatus('idle', null);
      return;
    }
    setMicStatus('starting', null);
    const nextStatus = await microphoneEngine.start(micMode);
    setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
  };

  const handleDismissMicError = () => {
    setMicStatus(micStatus === 'active' ? 'active' : 'idle', null);
  };

  const handleRotateRoom = () => {
    microphoneEngine.clearRemoteInput();
    setRoomId(rotateRoomId());
  };

  const handleStartGame = () => {
    if (sessionPhaseRef.current !== 'cover') return;
    microphoneEngine.resumeIfNeeded();
    springEngineRef.current = new ZooSpringEngine(animalId);
    springFrameRef.current = createInitialZooSpringFrame();
    touchBoostRef.current = 0;
    shoutHoldRef.current = false;
    manualTauntUntilRef.current = 0;
    setComicBubbleText(null);
    sessionPhaseRef.current = 'starting';
    setSessionPhase('starting');

    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
    }
    startTimerRef.current = window.setTimeout(() => {
      sessionPhaseRef.current = 'playing';
      setSessionPhase('playing');
      startTimerRef.current = null;
    }, COVER_EXIT_DURATION_MS);
  };

  const handleResetPeak = () => {
    springEngineRef.current.resetPeak();
    microphoneEngine.resetPeakDb();
  };

  const energyPct = Math.round(
    (hud.isBursting ? 1 : Math.max(0, Math.min(1, hud.burstCharge))) * 100,
  );
  const phoneConnected =
    receiverSnap.isReceivingLive || receiverSnap.connectedPhones > 0;
  const activeAnimal =
    ANIMAL_LIST.find((item) => item.id === animalId) ?? ANIMAL_LIST[0];
  const allEggsFound = discoveredEggs.length >= EASTER_EGG_CATALOG.length;

  const meterTierClass =
    hud.tier === 'burst'
      ? 'is-burst'
      : hud.tier === 'taunt'
        ? 'is-taunt'
        : hud.tier === 'shout'
          ? 'is-shout'
          : hud.tier === 'talk'
            ? 'is-talk'
            : '';

  const moodLabel = getHudMoodLabel(hud.tier, hud.escalationLevel);

  const displayedBubbleText = comicBubbleText ?? hud.tauntBubbleText;
  const isTauntBubble = Boolean(
    displayedBubbleText &&
      (hud.tier === 'taunt' ||
        (hud.tauntBubbleText !== null &&
          displayedBubbleText === hud.tauntBubbleText)),
  );

  const directMicClass =
    micStatus === 'active'
      ? 'zoo-pill-green'
      : micStatus === 'starting'
        ? 'zoo-pill-cream'
        : 'zoo-pill-blue';

  const directMicFullLabel =
    micStatus === 'active'
      ? '🟢 喊麦中'
      : micStatus === 'starting'
        ? '⏳ 授权中'
        : '🎙️ 本机开麦';

  const directMicCompactLabel =
    micStatus === 'active'
      ? '🟢 喊麦中'
      : micStatus === 'starting'
        ? '⏳ 授权中'
        : '🎙️ 开麦';

  const portraitMicLabel =
    micStatus === 'active'
      ? '🟢 喊麦收音中'
      : micStatus === 'starting'
        ? '⏳ 授权中'
        : '🎙️ 点我开麦';

  const hudFullscreenStyle =
    isFullscreen && zooFsMetrics.scale > 1
      ? {
          zoom: zooFsMetrics.scale,
          width: `${zooFsMetrics.virtualWidth}px`,
          height: `${zooFsMetrics.virtualHeight}px`,
          right: 'auto' as const,
          bottom: 'auto' as const,
        }
      : undefined;

  const isGameMounted = sessionPhase !== 'cover';
  const showCoverOverlay =
    sessionPhase === 'cover' || sessionPhase === 'starting';

  return (
    <div
      className="decibel-zoo-root"
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      onPointerDown={() => microphoneEngine.resumeIfNeeded()}
    >
      {isGameMounted && (
        <>
          <ZooCanvasStage
            animalId={animalId}
            frameRef={springFrameRef}
            chorusMode={chorusMode}
            onTouchBoostChange={handleTouchBoostChange}
            onEasterEggDiscover={handleEasterEggDiscover}
            onComicBubbleChange={handleComicBubbleChange}
          />

          {/* Comic Speech Bubble Floating Near Animal (Easter Egg or Smug Taunt) */}
          {displayedBubbleText && (
            <div
              className={`zoo-comic-bubble ${isTauntBubble ? 'is-taunt' : ''}`}
              role="status"
              aria-live="polite"
            >
              {displayedBubbleText}
            </div>
          )}

          {/* Celebratory Floating Toast for Newly Discovered Easter Egg */}
          {eggToastText && (
            <div className="zoo-egg-toast" role="status" aria-live="polite">
              {eggToastText}
            </div>
          )}

          {/* Main-Screen Dismissible Microphone Guidance Alert (iPhone Safari / WeChat / HTTPS) */}
          {micError && !qrModalOpen && (
            <div className="zoo-mic-alert" role="alert">
              <p className="zoo-mic-alert-text">⚠️ {micError}</p>
              <div className="zoo-mic-alert-actions">
                <button
                  type="button"
                  className="toon-btn toon-btn-green"
                  onClick={() => void handleToggleLocalMic()}
                >
                  🎙️ 重试开麦
                </button>
                {!platform.isMobilePhone && (
                  <button
                    type="button"
                    className="toon-btn toon-btn-blue"
                    onClick={() => {
                      handleDismissMicError();
                      setQrModalOpen(true);
                    }}
                  >
                    📱 改用扫码
                  </button>
                )}
                <button
                  type="button"
                  className="toon-btn toon-btn-white"
                  onClick={handleDismissMicError}
                >
                  知道了
                </button>
              </div>
            </div>
          )}

          {/* Flat Bright Cartoon HUD Overlay */}
          <div
            className="zoo-hud-layer"
            aria-label="分贝疯狂动物园界面"
            style={hudFullscreenStyle}
          >
        {/* Top Row: Back+Decibel+Eggs(+Portrait QR) | Burst Gauge | Direct Mic + QR + Progressive Test */}
        <div className="zoo-hud-top">
          {/* Top-Left: Chunky White Back Pill + Jelly Decibel Meter + Easter Egg Badge */}
          <div className="zoo-hud-top-left">
            <button
              type="button"
              className="zoo-pill zoo-back-btn"
              onClick={() => setActiveAppId('game-hub')}
              aria-label="返回大厅"
            >
              <span className="zoo-label-full">← 大厅</span>
              <span className="zoo-label-compact">←</span>
            </button>

            <button
              type="button"
              className={`zoo-meter-card ${meterTierClass}`}
              onClick={handleResetPeak}
              title="点按重置最高分贝"
              style={{ cursor: 'pointer', textAlign: 'left' }}
            >
              <div>
                <span
                  className="zoo-meter-db"
                  style={{
                    color:
                      hud.tier === 'burst'
                        ? '#FF6B35'
                        : hud.tier === 'taunt'
                          ? '#7E22CE'
                          : hud.tier === 'shout'
                            ? '#D97706'
                            : '#3A2313',
                  }}
                >
                  {hud.db.toFixed(1)}
                </span>
                <span className="zoo-meter-unit">dB</span>
              </div>
              <div className="zoo-meter-meta">
                <span className="zoo-meter-tier">{moodLabel}</span>
                <span className="zoo-meter-peak">
                  最高 {hud.peakDb.toFixed(1)} dB ·{' '}
                  {SOURCE_SHORT_LABELS[hud.source]}
                </span>
              </div>
            </button>

            <button
              type="button"
              className={`zoo-egg-badge ${allEggsFound ? 'is-complete' : ''}`}
              onClick={() => setEggModalOpen(true)}
            >
              <span className="zoo-label-full">
                🎁 彩蛋 {discoveredEggs.length}/{EASTER_EGG_CATALOG.length}
              </span>
              <span className="zoo-label-compact">
                🎁 {discoveredEggs.length}/{EASTER_EGG_CATALOG.length}
              </span>
            </button>

            <button
              type="button"
              className={`zoo-pill zoo-qr-portrait-btn ${
                phoneConnected ? 'zoo-pill-green' : 'zoo-pill-blue'
              }`}
              onClick={() => setQrModalOpen(true)}
              aria-label="手机扫码无线喊麦"
            >
              {phoneConnected ? '📱✓' : '📱'}
            </button>

            <button
              type="button"
              className={`zoo-pill zoo-fs-portrait-btn ${isFullscreen ? 'is-active' : ''}`}
              onClick={() => void toggleFullscreen()}
              aria-pressed={isFullscreen}
              aria-label={isFullscreen ? '退出全屏显示' : '全屏显示撑满窗口'}
              title={isFullscreen ? '退出全屏 (Esc)' : '全屏撑满窗口'}
            >
              <FullscreenToggleIcon active={isFullscreen} size={16} />
            </button>
          </div>

          {/* Top-Center: Stress-Relief Burst Energy Gauge + Progressive Test Button */}
          <div className="zoo-hud-top-center">
            <div className="zoo-center-row">
              <div className="zoo-energy-bar">
                <div className="zoo-energy-header">
                  <span>
                    {activeAnimal.emoji} {activeAnimal.name} ·{' '}
                    {activeAnimal.sensitivityTag}
                  </span>
                  <span className="zoo-energy-pct">
                    {hud.isBursting
                      ? `${Math.max(0.1, hud.burstRemainingSec).toFixed(1)}s`
                      : `${energyPct}%`}
                  </span>
                </div>
                <div className="zoo-energy-track">
                  <div
                    className={`zoo-energy-fill ${hud.isBursting ? 'is-bursting' : ''}`}
                    style={{ width: `${energyPct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                className="zoo-pill zoo-pill-orange zoo-top-test-btn"
                onPointerDown={handleTestVocalDown}
                onPointerUp={handleTestVocalUp}
                onPointerLeave={handleTestVocalCancel}
                onPointerCancel={handleTestVocalCancel}
              >
                <span className="zoo-label-full">🔥 轻点挑衅 / 按住逐级吼</span>
                <span className="zoo-label-compact">🔥 试吼</span>
              </button>
            </div>

            {hud.isBursting && (
              <div className="zoo-burst-banner" role="status">
                💥 破音暴走啦!
              </div>
            )}
          </div>

          {/* Top-Right: Fullscreen Toggle + 1-Tap Direct Local/iPhone Mic + Wireless QR */}
          <div className="zoo-hud-top-right">
            <button
              type="button"
              className={`zoo-pill zoo-fullscreen-btn ${isFullscreen ? 'is-active' : ''}`}
              onClick={() => void toggleFullscreen()}
              aria-pressed={isFullscreen}
              aria-label={isFullscreen ? '退出全屏显示' : '全屏显示撑满窗口'}
              title={isFullscreen ? '退出全屏 (Esc)' : '全屏撑满窗口'}
            >
              <FullscreenToggleIcon active={isFullscreen} size={20} />
              <span className="zoo-label-full">
                {isFullscreen ? '退出全屏' : '全屏'}
              </span>
              <span className="zoo-label-compact">
                {isFullscreen ? '退出' : '全屏'}
              </span>
            </button>

            <button
              type="button"
              className={`zoo-pill ${directMicClass}`}
              onClick={() => void handleToggleLocalMic()}
            >
              <span className="zoo-label-full">{directMicFullLabel}</span>
              <span className="zoo-label-compact">{directMicCompactLabel}</span>
            </button>

            <button
              type="button"
              className={`zoo-pill ${
                phoneConnected ? 'zoo-pill-green' : 'zoo-pill-blue'
              }`}
              onClick={() => setQrModalOpen(true)}
            >
              <span className="zoo-label-full">
                {phoneConnected ? '📱 已连手机' : '📱 扫码喊麦'}
              </span>
              <span className="zoo-label-compact">
                📱 {phoneConnected ? '已连' : '扫码'}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom-Left: Trio Chorus Mode Toggle (CSS-positioned for desktop/car & phone landscape) */}
        <button
          type="button"
          className={`zoo-chorus-btn ${chorusMode === 'trio' ? 'active' : ''}`}
          onClick={handleCycleChorusMode}
        >
          <span className="zoo-label-full">{CHORUS_LABELS[chorusMode]}</span>
          <span className="zoo-label-compact">
            {CHORUS_COMPACT_LABELS[chorusMode]}
          </span>
        </button>

        {/* Bottom-Center: Portrait Thumb Actions + Chunky Grass-Green 5-Animal Pill Dock */}
        <div className="zoo-dock-wrap">
          {/* Portrait-only thumb-zone action row right above the 5-animal dock */}
          <div className="zoo-portrait-actions">
            <button
              type="button"
              className={`zoo-pill ${directMicClass}`}
              style={{ flex: 1.2 }}
              onClick={() => void handleToggleLocalMic()}
            >
              {portraitMicLabel}
            </button>

            <button
              type="button"
              className="zoo-pill zoo-pill-orange"
              style={{ flex: 1 }}
              onPointerDown={handleTestVocalDown}
              onPointerUp={handleTestVocalUp}
              onPointerLeave={handleTestVocalCancel}
              onPointerCancel={handleTestVocalCancel}
            >
              🔥 按住试吼
            </button>

            <button
              type="button"
              className={`zoo-chorus-btn ${chorusMode === 'trio' ? 'active' : ''}`}
              onClick={handleCycleChorusMode}
            >
              {CHORUS_COMPACT_LABELS[chorusMode]}
            </button>
          </div>

          <div className="zoo-animal-dock" role="tablist" aria-label="切换动物">
            {ANIMAL_LIST.map((animal) => {
              const selected = animal.id === animalId;
              return (
                <button
                  key={animal.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`zoo-animal-btn ${selected ? 'active' : ''}`}
                  onClick={() => setAnimalId(animal.id)}
                >
                  <span className="zoo-animal-main">
                    <span>{animal.emoji}</span>
                    <span>{animal.name}</span>
                  </span>
                  <span className="zoo-animal-trait">
                    {animal.sensitivityTag} · {animal.wakeDb}dB+
                  </span>
                </button>
              );
            })}
          </div>
          <p className="zoo-dock-hint">
            小声会被动物挑衅哦 · 越用力吼越疯癫 · 多指互动解锁 8 个隐藏彩蛋
          </p>
        </div>
          </div>
        </>
      )}

      {/* Start Cover Screen — displayed until player taps ▶ 开始游戏 */}
      {showCoverOverlay && (
        <ZooCoverScreen
          exiting={sessionPhase === 'starting'}
          isFullscreen={isFullscreen}
          modalOpen={qrModalOpen || eggModalOpen}
          onOpenQrModal={() => setQrModalOpen(true)}
          onOpenEggs={() => setEggModalOpen(true)}
          discoveredEggsCount={discoveredEggs.length}
          totalEggsCount={EASTER_EGG_CATALOG.length}
          phoneCount={phoneConnected ? Math.max(1, receiverSnap.connectedPhones) : 0}
          onStartGame={handleStartGame}
          onBackToHub={() => setActiveAppId('game-hub')}
          onToggleFullscreen={() => void toggleFullscreen()}
        />
      )}

      {/* Mystery Easter Egg Checklist Modal (Zero Spoilers for Locked Eggs!) */}
      {eggModalOpen && (
        <div
          className="zoo-egg-modal"
          role="dialog"
          aria-modal="true"
          aria-label="隐藏触控彩蛋收集册"
          onClick={() => setEggModalOpen(false)}
        >
          <div
            className="zoo-egg-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="zoo-egg-header">
              <h2 className="zoo-egg-title">
                🎁 隐藏互动彩蛋（{discoveredEggs.length}/
                {EASTER_EGG_CATALOG.length}）
              </h2>
              <button
                type="button"
                className="zoo-qr-close"
                onClick={() => setEggModalOpen(false)}
                aria-label="关闭彩蛋收集册"
              >
                ✕
              </button>
            </div>

            <p className="zoo-egg-teaser">
              ✨ 试试单指、双指、三指在动物身上不同部位互动吧~ 每次发现新彩蛋都会自动点亮图鉴！
            </p>

            <div className="zoo-egg-grid">
              {EASTER_EGG_CATALOG.map((egg, index) => {
                const unlocked = discoveredEggs.includes(egg.id);
                return (
                  <div
                    key={egg.id}
                    className={`zoo-egg-item ${unlocked ? '' : 'locked'}`}
                  >
                    <div className="zoo-egg-emoji">
                      {unlocked ? egg.emoji : '❓'}
                    </div>
                    <div className="zoo-egg-meta">
                      <span className="zoo-egg-name">
                        {unlocked ? egg.title : `神秘彩蛋 #${index + 1}`}
                      </span>
                      <span className="zoo-egg-sub">
                        {unlocked
                          ? `“${egg.comicText}”`
                          : '试试单指、双指、三指在动物身上不同部位互动吧~'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="zoo-egg-footer">
              <span className="zoo-qr-note">
                {allEggsFound
                  ? '🏆 太强啦！8 个隐藏彩蛋已全部集齐！'
                  : `还差 ${EASTER_EGG_CATALOG.length - discoveredEggs.length} 个神秘彩蛋等你发掘`}
              </span>
              <button
                type="button"
                className="toon-btn toon-btn-white"
                onClick={handleResetEggs}
                disabled={discoveredEggs.length === 0}
              >
                🔄 重置收集
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bright Cream Cartoon Popover Modal for Phone Wireless Mic Pairing */}
      {qrModalOpen && (
        <div
          className={showCoverOverlay ? 'zoo-qr-modal cover-pairing' : 'zoo-qr-modal'}
          role="dialog"
          aria-modal="true"
          aria-label="手机无线喊麦扫码配对"
          onKeyDown={(event) => { if (event.key === 'Escape') setQrModalOpen(false); }}
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="zoo-qr-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="zoo-qr-header">
              <h2 className="zoo-qr-title">📱 手机扫码当无线大喇叭</h2>
              <button
                type="button"
                className="zoo-qr-close"
                onClick={() => setQrModalOpen(false)}
                aria-label="关闭扫码弹窗"
                autoFocus
              >
                ✕
              </button>
            </div>

            <div className="zoo-qr-body">
              <div className="zoo-qr-img-wrap">
                {qrDataUrl ? (
                  <img
                    className="zoo-qr-img"
                    src={qrDataUrl}
                    alt="手机喊麦二维码"
                  />
                ) : (
                  <span>生成二维码...</span>
                )}
              </div>

              <div className="zoo-qr-room-badge">
                <span>房间号</span>
                <span>#{roomId}</span>
              </div>

              <div className="zoo-qr-lines">
                {receiverSnap.lines.map((line) => (
                  <span
                    key={line.id}
                    className={`zoo-qr-line-pill ${
                      line.status === 'connected' ? 'on' : ''
                    }`}
                  >
                    <i />
                    {line.label}
                  </span>
                ))}
              </div>

              <p className="zoo-qr-note">
                {receiverSnap.isReceivingLive
                  ? `🟢 已连 ${Math.max(1, receiverSnap.connectedPhones)} 台手机，正在收音！`
                  : receiverSnap.connectedPhones > 0
                    ? `🟡 已连 ${receiverSnap.connectedPhones} 台手机，请点手机绿色大按钮开麦！`
                    : '用手机扫码，再按提示开启麦克风。'}
              </p>

              {showCoverOverlay && (
                <button
                  type="button"
                  className="toon-btn toon-btn-orange cover-paired-play"
                  onClick={() => {
                    setQrModalOpen(false);
                    handleStartGame();
                  }}
                >
                  ▶ 开始游戏
                </button>
              )}
              <div className="zoo-qr-actions">
                <button
                  type="button"
                  className={`toon-btn ${
                    micStatus === 'active'
                      ? 'toon-btn-orange'
                      : 'toon-btn-green'
                  }`}
                  onClick={() => void handleToggleLocalMic()}
                  disabled={micStatus === 'starting'}
                >
                  {micStatus === 'active'
                    ? '⏹ 停止本机麦'
                    : '🎙️ 本机开麦'}
                </button>

                <button
                  type="button"
                  className="toon-btn toon-btn-white"
                  onClick={handleRotateRoom}
                >
                  🔄 换码
                </button>
              </div>

              {micError && (
                <p className="zoo-qr-note" style={{ color: '#D94E1F' }}>
                  {micError}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
