import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  getOrCreateRoomId,
  microphoneEngine,
  onRemoteAnimalCommand,
  rotateRoomId,
  transientAudio,
  useCockpitStore,
  type AudioSourceKind,
  type CarReceiverSnapshot,
} from '../../foundation';
import { ZooCanvasStage } from './scene/ZooCanvasStage';
import { createInitialZooSpringFrame, ZooSpringEngine } from './springEngine';
import {
  ANIMAL_LIST,
  type AnimalId,
  type ExpressionTier,
  type ZooSpringFrame,
} from './types';

interface ZooHudReadout {
  db: number;
  peakDb: number;
  burstCharge: number;
  isBursting: boolean;
  burstRemainingSec: number;
  tier: ExpressionTier;
  source: AudioSourceKind;
}

const TIER_MOOD_LABELS: Record<ExpressionTier, string> = {
  calm: '😌 乖巧待机',
  talk: '😆 开始起劲',
  shout: '😱 放肆大吼',
  burst: '💥 破音暴走!',
};

const SOURCE_SHORT_LABELS: Record<AudioSourceKind, string> = {
  'remote-phone': '手机麦',
  mic: '本机麦',
  mock: '模拟源',
  idle: '触控/待音',
};

export function DecibelZooApp() {
  const setActiveAppId = useCockpitStore((s) => s.setActiveAppId);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const micMode = useCockpitStore((s) => s.micMode);
  const micError = useCockpitStore((s) => s.micError);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);

  const [animalId, setAnimalId] = useState<AnimalId>('giraffe');
  const [roomId, setRoomId] = useState<string>(() => getOrCreateRoomId());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);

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

  const springEngineRef = useRef<ZooSpringEngine>(new ZooSpringEngine());
  const springFrameRef = useRef<ZooSpringFrame>(createInitialZooSpringFrame());
  const touchBoostRef = useRef<number>(0);
  const shoutHoldRef = useRef<boolean>(false);
  const manualShoutUntilRef = useRef<number>(0);

  const [hud, setHud] = useState<ZooHudReadout>({
    db: 30,
    peakDb: 30,
    burstCharge: 0,
    isBursting: false,
    burstRemainingSec: 0,
    tier: 'calm',
    source: 'idle',
  });

  const phoneJoinUrl = buildPhoneJoinUrl(roomId);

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

    const pollTimer = window.setInterval(() => {
      setReceiverSnap(receiver.getSnapshot());
    }, 500);

    return () => {
      window.clearInterval(pollTimer);
      receiver.close();
    };
  }, [roomId]);

  // Remote animal switch commands sent from the phone megaphone controller
  useEffect(() => {
    return onRemoteAnimalCommand((remoteAnimal) => {
      setAnimalId(remoteAnimal);
    });
  }, []);

  // 60Hz/90Hz frame loop: samples audio, steps spring physics, mirrors transientAudio, throttles HUD (~15Hz)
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
        effectiveDb = Math.max(effectiveDb, 102);
      } else if (manualShoutUntilRef.current > now) {
        effectiveDb = Math.max(effectiveDb, 96.5);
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

  const handleShoutDown = () => {
    shoutHoldRef.current = true;
    manualShoutUntilRef.current = performance.now() + 2400;
    springEngineRef.current.triggerManualBurst();
  };

  const handleShoutUp = () => {
    shoutHoldRef.current = false;
  };

  const handleToggleLocalMic = async () => {
    if (micStatus === 'active') {
      microphoneEngine.stop();
      setMicStatus('idle', null);
      return;
    }
    setMicStatus('starting', null);
    const nextStatus = await microphoneEngine.start(micMode);
    setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
  };

  const handleRotateRoom = () => {
    microphoneEngine.clearRemoteInput();
    setRoomId(rotateRoomId());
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

  const meterTierClass =
    hud.tier === 'burst'
      ? 'is-burst'
      : hud.tier === 'shout'
        ? 'is-shout'
        : hud.tier === 'talk'
          ? 'is-talk'
          : '';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#3CCBE0',
      }}
    >
      <ZooCanvasStage
        animalId={animalId}
        frameRef={springFrameRef}
        onTouchBoostChange={handleTouchBoostChange}
      />

      {/* Flat Bright Cartoon HUD Overlay */}
      <div className="zoo-hud-layer" aria-label="分贝疯狂动物园界面">
        {/* Top Row: Back+Decibel | Burst Gauge | Phone Mic + Test Shout */}
        <div className="zoo-hud-top">
          {/* Top-Left: Chunky White Back Pill + Jelly Decibel Meter */}
          <div className="zoo-hud-top-left">
            <button
              type="button"
              className="zoo-pill"
              onClick={() => setActiveAppId('game-hub')}
            >
              ← 大厅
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
                <span className="zoo-meter-tier">
                  {TIER_MOOD_LABELS[hud.tier]}
                </span>
                <span className="zoo-meter-peak">
                  最高 {hud.peakDb.toFixed(1)} dB ·{' '}
                  {SOURCE_SHORT_LABELS[hud.source]}
                </span>
              </div>
            </button>
          </div>

          {/* Top-Center: Stress-Relief Burst Energy Gauge */}
          <div className="zoo-hud-top-center">
            <div className="zoo-energy-bar">
              <div className="zoo-energy-header">
                <span>
                  {activeAnimal.emoji} 解压暴走能量槽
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

            {hud.isBursting && (
              <div className="zoo-burst-banner" role="status">
                💥 破音暴走啦!
              </div>
            )}
          </div>

          {/* Top-Right: Phone Wireless Mic Capsule + Test Shout Button */}
          <div className="zoo-hud-top-right">
            <button
              type="button"
              className={`zoo-pill ${
                phoneConnected ? 'zoo-pill-green' : 'zoo-pill-blue'
              }`}
              onClick={() => setQrModalOpen(true)}
            >
              📱 手机喊麦（{phoneConnected ? '已连' : '扫码'}）
            </button>

            <button
              type="button"
              className="zoo-pill zoo-pill-orange"
              onPointerDown={handleShoutDown}
              onPointerUp={handleShoutUp}
              onPointerLeave={handleShoutUp}
              onPointerCancel={handleShoutUp}
            >
              🔥 试吼暴走
            </button>
          </div>
        </div>

        {/* Bottom-Center: Reference-Inspired Chunky Grass-Green Pill Animal Dock */}
        <div className="zoo-dock-wrap">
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
                  <span>{animal.emoji}</span>
                  <span>{animal.name}</span>
                </button>
              );
            })}
          </div>
          <p className="zoo-dock-hint">
            对着手机大吼 · 或直接按住拖拽动物部位拉长解压
          </p>
        </div>
      </div>

      {/* Bright Cream Cartoon Popover Modal for Phone Wireless Mic Pairing */}
      {qrModalOpen && (
        <div
          className="zoo-qr-modal"
          role="dialog"
          aria-modal="true"
          aria-label="手机无线喊麦扫码配对"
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
                  ? `🟢 正在实时收音（已连 ${Math.max(1, receiverSnap.connectedPhones)} 台手机 · 已收 ${receiverSnap.packetCount} 包）`
                  : receiverSnap.connectedPhones > 0
                    ? `🟡 已连 ${receiverSnap.connectedPhones} 台手机，请点手机绿色大按钮开麦！`
                    : '用手机相机或浏览器扫码，对着吼即可拉长车机上的动物，还能遥控切换动物！'}
              </p>

              <div className="zoo-qr-actions">
                <button
                  type="button"
                  className={`toon-btn ${
                    micStatus === 'active'
                      ? 'toon-btn-orange'
                      : 'toon-btn-green'
                  }`}
                  onClick={() => void handleToggleLocalMic()}
                >
                  {micStatus === 'active'
                    ? '⏹ 停止本机麦'
                    : '🎙️ 本机/电脑直接开麦'}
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
