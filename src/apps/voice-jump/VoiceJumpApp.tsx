import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { FullscreenToggleIcon } from '../../components/FullscreenToggleIcon';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  getOrCreateRoomId,
  microphoneEngine,
  rotateRoomId,
  transientAudio,
  useCockpitStore,
  type CarPlayerStanding,
  type CarReceiverSnapshot,
} from '../../foundation';
import { useFullscreenMode } from '../../utils/fullscreen';
import { ANIMAL_LIST } from '../decibel-zoo/types';
import {
  MarimbaVoiceSynth,
  shouldPlayCarChargeChime,
} from './audio/marimbaSynth';
import {
  clearLeaderboard,
  loadLeaderboard,
  type LeaderboardEntry,
} from './leaderboardStore';
import type { ParkourFrameSnapshot } from './parkourEngine';
import { ParkourCanvasStage } from './scene/ParkourCanvasStage';
import { VoiceJumpSessionCoordinator } from './sessionCoordinator';
import {
  ANIMAL_EMOJI_MAP,
  CAR_SEAT_TAGS,
  COMBO_TIER_LABELS,
  type JumperAnimalId,
} from './types';
import { VoiceJumpCoverScreen } from './VoiceJumpCoverScreen';

interface VoiceJumpHudState {
  phase: 'playing' | 'gameover';
  leaderDistanceM: number;
  localDb: number;
  activeChargeSec: number;
  isAnyCharging: boolean;
  standings: CarPlayerStanding[];
  waitingCount: number;
  localCoPlayAvailable: boolean;
  multiPhoneAntiCrosstalk: boolean;
  restartCooldownSec: number;
  stragglerBanner: {
    nickname: string;
    lagM: number;
    stormSec: number;
    hintSec: number | null;
  } | null;
  comicBanner: string | null;
  showTutorialTip: boolean;
}

export function VoiceJumpApp() {
  const setActiveAppId = useCockpitStore((s) => s.setActiveAppId);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const micMode = useCockpitStore((s) => s.micMode);
  const micError = useCockpitStore((s) => s.micError);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);
  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [roomId, setRoomId] = useState<string>(() => getOrCreateRoomId());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [boardModalOpen, setBoardModalOpen] = useState<boolean>(false);
  const [localAnimal, setLocalAnimal] = useState<JumperAnimalId>('marmot');
  const [localSeatTag, setLocalSeatTag] = useState<string>('主驾');
  const [isHoldingManual, setIsHoldingManual] = useState<boolean>(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() =>
    loadLeaderboard(),
  );
  const [renderRevision, setRenderRevision] = useState<number>(0);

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

  const coordinatorRef = useRef<VoiceJumpSessionCoordinator>(
    new VoiceJumpSessionCoordinator({ startPaused: true }),
  );
  const snapshotRef = useRef<ParkourFrameSnapshot>(
    coordinatorRef.current.getSnapshot(),
  );
  const confettiBurstRef = useRef({ x: 0, y: 0, seq: 0 });
  const synthRef = useRef<MarimbaVoiceSynth | null>(null);
  const receiverRef = useRef<CarMicReceiver | null>(null);
  const micStatusRef = useRef(micStatus);
  micStatusRef.current = micStatus;
  const connectedPhonesRef = useRef(0);
  connectedPhonesRef.current = receiverSnap.connectedPhones;

  const [hud, setHud] = useState<VoiceJumpHudState>(() => ({
    phase: 'playing',
    leaderDistanceM: 0,
    localDb: 30,
    activeChargeSec: 0,
    isAnyCharging: false,
    standings: coordinatorRef.current.engine.getRankedStandings(),
    waitingCount: 0,
    localCoPlayAvailable: false,
    multiPhoneAntiCrosstalk: false,
    restartCooldownSec: 0,
    stragglerBanner: null,
    comicBanner: null,
    showTutorialTip: true,
  }));

  const phoneJoinUrl = buildPhoneJoinUrl(roomId, 'voice-jump');

  // Synthesize crisp marimba/cartoon audio feedback (respects anti-feedback mute)
  useEffect(() => {
    const synth = new MarimbaVoiceSynth();
    synthRef.current = synth;
    return () => {
      synth.dispose();
      synthRef.current = null;
    };
  }, []);

  // Offline QR code linking directly into Voice Jump wireless handle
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

  // Multi-phone MQTT receiver: routes every phoneId independently (no single-channel mixing!)
  useEffect(() => {
    const receiver = new CarMicReceiver(
      roomId,
      (pkt) => {
        coordinatorRef.current.ingestRemoteMic(pkt);
      },
      (snap) => {
        setReceiverSnap(snap);
        if (coordinatorRef.current.syncLivePhones(receiver.getConnectedPhoneIds())) {
          setRenderRevision((v) => v + 1);
        }
      },
      undefined,
      (playerPkt) => {
        const restarted = coordinatorRef.current.handleRemotePlayer(playerPkt);
        setRenderRevision((v) => v + 1);
        if (restarted) {
          setLeaderboard(loadLeaderboard());
        }
        receiver.broadcastRoomState(
          coordinatorRef.current.buildRoomStatePayload(
            receiver.getSnapshot().connectedPhones,
          ),
        );
      },
    );
    receiverRef.current = receiver;
    receiver.start();

    const stateBroadcastTimer = window.setInterval(() => {
      const snap = receiver.getSnapshot();
      setReceiverSnap(snap);
      if (coordinatorRef.current.syncLivePhones(receiver.getConnectedPhoneIds())) {
        setRenderRevision((v) => v + 1);
      }
      receiver.broadcastRoomState(
        coordinatorRef.current.buildRoomStatePayload(snap.connectedPhones),
      );
    }, 1000);

    return () => {
      window.clearInterval(stateBroadcastTimer);
      receiver.close();
      receiverRef.current = null;
    };
  }, [roomId]);

  // Keyboard Spacebar shortcut for smooth desktop/cockpit testing (active only after clicking Start)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !e.repeat &&
        hasStarted &&
        !qrModalOpen &&
        !boardModalOpen
      ) {
        e.preventDefault();
        coordinatorRef.current.setLocalManualHold(true);
        setIsHoldingManual(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        coordinatorRef.current.setLocalManualHold(false);
        setIsHoldingManual(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hasStarted, qrModalOpen, boardModalOpen]);

  // 60Hz/90Hz frame loop driving audio sampling, physics, synth & throttled 15Hz HUD
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    let lastHudSync = 0;
    let lastRunnerCount = 1;
    let lastRosterSig = '';
    let lastBlockCount = 19;
    let lastLeaderBlock = 0;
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
      transientAudio.source = sample.source;

      // Feed ONLY local mic / mock input into LOCAL slot (remote phones enter via CarMicReceiver)
      const localDb =
        sample.source === 'mic' || sample.source === 'mock'
          ? sample.displayDb
          : 30;

      const coord = coordinatorRef.current;
      const events = coord.step(dt, localDb);
      const snap = coord.getSnapshot();
      snapshotRef.current = snap;

      // Audio SFX & confetti reactions
      const synth = synthRef.current;
      const chargingRunner = snap.runners.find(
        (r) => r.alive && r.state === 'charging',
      );
      const allowCarChime = shouldPlayCarChargeChime({
        localMicActive: micStatusRef.current === 'active',
        connectedPhones: Math.max(
          connectedPhonesRef.current,
          coord.getConnectedPhoneCount(),
        ),
      });
      synth?.updateChargeTone(
        Boolean(chargingRunner),
        chargingRunner?.chargeNormalized ?? 0,
        allowCarChime,
      );

      let needsStageRevision = false;
      for (const ev of events) {
        if (ev.kind === 'jump') {
          synth?.playJumpBoing();
        } else if (ev.kind === 'bullseye' || ev.kind === 'safe') {
          synth?.playLanding(ev.kind === 'bullseye', ev.comboTier ?? 0);
          if (ev.kind === 'bullseye' || (ev.comboTier ?? 0) >= 2) {
            const runner = snap.runners.find((r) => r.actorId === ev.actorId);
            if (runner) {
              confettiBurstRef.current = {
                x: runner.worldX,
                y: 0.4,
                seq: confettiBurstRef.current.seq + 1,
              };
            }
          }
          needsStageRevision = true;
        } else if (ev.kind === 'rescue') {
          synth?.playFireRescue();
          const runner = snap.runners.find((r) => r.actorId === ev.actorId);
          if (runner) {
            confettiBurstRef.current = {
              x: runner.worldX,
              y: 0.8,
              seq: confettiBurstRef.current.seq + 1,
            };
          }
        } else if (ev.kind === 'death') {
          synth?.playDeathGag(ev.deathReason);
        } else if (ev.kind === 'gameover') {
          setIsHoldingManual(false);
          setLeaderboard(loadLeaderboard());
          receiverRef.current?.broadcastRoomState(
            coord.buildRoomStatePayload(connectedPhonesRef.current),
          );
        }
      }

      const maxBlockIdx = snap.runners.reduce(
        (acc, r) => Math.max(acc, r.currentBlockIndex),
        0,
      );
      const rosterSig = snap.runners
        .map(
          (r) =>
            `${r.actorId}:${r.animal}:${r.slot}:${r.nickname}:${r.distanceM.toFixed(1)}`,
        )
        .join('|');
      if (
        needsStageRevision ||
        snap.runners.length !== lastRunnerCount ||
        rosterSig !== lastRosterSig ||
        snap.blocks.length !== lastBlockCount ||
        maxBlockIdx !== lastLeaderBlock
      ) {
        lastRunnerCount = snap.runners.length;
        lastRosterSig = rosterSig;
        lastBlockCount = snap.blocks.length;
        lastLeaderBlock = maxBlockIdx;
        setRenderRevision((v) => v + 1);
      }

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
        const standings = coord.engine.getRankedStandings();
        const stormRunner = snap.runners.find(
          (r) => r.alive && r.stormWarningSec !== null,
        );
        const bubbleRunner = snap.runners.find((r) => Boolean(r.comicBubbleText));
        const showTut = snap.runners.some(
          (r) => r.alive && r.showTutorialGuide,
        );
        setHud({
          phase: snap.phase,
          leaderDistanceM: snap.leaderDistanceM,
          localDb,
          activeChargeSec: chargingRunner?.chargeSec ?? 0,
          isAnyCharging: Boolean(chargingRunner),
          standings,
          waitingCount: snap.waitingPhoneIds.length,
          localCoPlayAvailable: snap.localCoPlayAvailable,
          multiPhoneAntiCrosstalk: coord.isMultiPhoneAntiCrosstalk(),
          restartCooldownSec: snap.restartCooldownSec,
          stragglerBanner: stormRunner
            ? {
                nickname: stormRunner.nickname,
                lagM: Math.max(
                  0,
                  Math.round((snap.leaderDistanceM - stormRunner.worldX) * 10) /
                    10,
                ),
                stormSec: stormRunner.stormWarningSec ?? 0,
                hintSec: stormRunner.nextGapHintSec,
              }
            : null,
          comicBanner: bubbleRunner?.comicBubbleText ?? null,
          showTutorialTip: showTut,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleManualHoldDown = useCallback(() => {
    microphoneEngine.resumeIfNeeded();
    coordinatorRef.current.setLocalManualHold(true);
    setIsHoldingManual(true);
  }, []);

  const handleManualHoldUp = useCallback(() => {
    coordinatorRef.current.setLocalManualHold(false);
    setIsHoldingManual(false);
  }, []);

  const handleStageTap = useCallback(() => {
    coordinatorRef.current.engine.skipDeathAnimation();
  }, []);

  const handleSelectLocalAnimal = (animal: JumperAnimalId) => {
    setLocalAnimal(animal);
    coordinatorRef.current.setLocalProfile({ animal });
    setRenderRevision((v) => v + 1);
  };

  const handleSelectLocalSeatTag = (tag: string) => {
    setLocalSeatTag(tag);
    const updated = coordinatorRef.current.renameSavedRoundEntry('LOCAL', tag);
    setLeaderboard(updated);
  };

  const handleEnableLocalCoPlay = () => {
    if (coordinatorRef.current.enableLocalCoPlay()) {
      setRenderRevision((v) => v + 1);
    }
  };

  const handleStartGame = useCallback(() => {
    microphoneEngine.resumeIfNeeded();
    coordinatorRef.current.startGame();
    snapshotRef.current = coordinatorRef.current.getSnapshot();
    setHasStarted(true);
    setRenderRevision((v) => v + 1);
    synthRef.current?.playLanding(true, 1);
    receiverRef.current?.broadcastRoomState(
      coordinatorRef.current.buildRoomStatePayload(connectedPhonesRef.current),
    );
  }, []);

  const handleReturnToCover = useCallback(() => {
    setIsHoldingManual(false);
    coordinatorRef.current.setLocalManualHold(false);
    coordinatorRef.current.returnToCover();
    snapshotRef.current = coordinatorRef.current.getSnapshot();
    setHasStarted(false);
    setRenderRevision((v) => v + 1);
    receiverRef.current?.broadcastRoomState(
      coordinatorRef.current.buildRoomStatePayload(connectedPhonesRef.current),
    );
  }, []);

  const handleRestartRound = () => {
    setIsHoldingManual(false);
    coordinatorRef.current.setLocalManualHold(false);
    coordinatorRef.current.resetRound();
    snapshotRef.current = coordinatorRef.current.getSnapshot();
    setRenderRevision((v) => v + 1);
    receiverRef.current?.broadcastRoomState(
      coordinatorRef.current.buildRoomStatePayload(connectedPhonesRef.current),
    );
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
    setIsHoldingManual(false);
    microphoneEngine.clearRemoteInput();
    coordinatorRef.current.resetForNewRoom();
    snapshotRef.current = coordinatorRef.current.getSnapshot();
    setRenderRevision((v) => v + 1);
    setRoomId(rotateRoomId());
  };

  const handleClearLeaderboard = () => {
    clearLeaderboard();
    setLeaderboard([]);
  };

  const phoneCount = Math.max(
    receiverSnap.connectedPhones,
    coordinatorRef.current.getConnectedPhoneCount(),
  );
  const localRunnerInRound = hud.standings.some((p) => p.phoneId === 'LOCAL');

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
      {hasStarted && (
        <ParkourCanvasStage
          snapshotRef={snapshotRef}
          confettiBurstRef={confettiBurstRef}
          renderRevision={renderRevision}
          onStageTap={handleStageTap}
        />
      )}

      {/* Pre-Game Illustrated Cover Screen (click Start to play) */}
      {!hasStarted && (
        <VoiceJumpCoverScreen
          localAnimal={localAnimal}
          localRunnerInRound={localRunnerInRound}
          standings={hud.standings}
          phoneCount={phoneCount}
          leaderboardCount={leaderboard.length}
          isFullscreen={isFullscreen}
          onStartGame={handleStartGame}
          onSelectLocalAnimal={handleSelectLocalAnimal}
          modalOpen={qrModalOpen || boardModalOpen}
          onOpenQrModal={() => setQrModalOpen(true)}
          onOpenLeaderboard={() => {
            setLeaderboard(loadLeaderboard());
            setBoardModalOpen(true);
          }}
          onToggleFullscreen={() => void toggleFullscreen()}
          onBackToHub={() => setActiveAppId('game-hub')}
        />
      )}

      {/* Comic Speech Reaction Bubble */}
      {hasStarted && hud.comicBanner && hud.phase === 'playing' && (
        <div className="vj-comic-toast" role="status" aria-live="polite">
          {hud.comicBanner}
        </div>
      )}

      {/* Left-Edge 10m Storm-Cloud Chase Banner for Trailing Runners */}
      {hasStarted && hud.stragglerBanner && hud.phase === 'playing' && (
        <div className="vj-storm-pill" role="alert">
          <span>⬅️ {hud.stragglerBanner.nickname}</span>
          <span>落后 {hud.stragglerBanner.lagM.toFixed(1)}m</span>
          <strong>⛈️ 乌云 {hud.stragglerBanner.stormSec.toFixed(1)}s</strong>
          {hud.stragglerBanner.hintSec !== null && (
            <span className="vj-storm-hint">
              下一跳约喊 {hud.stragglerBanner.hintSec.toFixed(1)}s
            </span>
          )}
        </div>
      )}

      {/* Automotive-Safe Bright Flat-Cartoon HUD Overlay */}
      {hasStarted && (
      <div className="vj-hud-layer" aria-label="声浪跳跳乐游戏界面">
        {/* Top Row: Back + Distance/Charge | 1-4 Player Race Strip | QR + Leaderboard + Co-Play */}
        <div className="vj-hud-top">
          <div className="vj-hud-top-left">
            <button
              type="button"
              className="zoo-pill"
              onClick={() => setActiveAppId('game-hub')}
            >
              ← 大厅
            </button>

            <button
              type="button"
              className="zoo-pill zoo-pill-cream"
              onClick={handleReturnToCover}
            >
              🎨 封面
            </button>

            <button
              type="button"
              className={`zoo-pill ${micStatus === 'active' ? 'zoo-pill-green' : 'zoo-pill-cream'}`}
              onClick={() => void handleToggleLocalMic()}
            >
              {micStatus === 'active' ? '🟢 麦已开' : '🎙️ 开麦'}
            </button>

            <div className={`vj-meter-pill ${hud.isAnyCharging ? 'is-charging' : ''}`}>
              <div className="vj-meter-primary">
                <span className="vj-meter-val">
                  {hud.leaderDistanceM.toFixed(1)}
                </span>
                <span className="vj-meter-unit">m</span>
              </div>
              <div className="vj-meter-sub">
                <span>
                  {hud.isAnyCharging
                    ? `🔊 蓄力 ${hud.activeChargeSec.toFixed(2)}s`
                    : `${hud.localDb.toFixed(0)} dB · 待起跳`}
                </span>
                <span>
                  {hud.multiPhoneAntiCrosstalk
                    ? '🛡️ 多麦 68dB 抗串音'
                    : '🎙️ 56dB 纯时长声控'}
                </span>
              </div>
            </div>
          </div>

          {/* Top-Center: 1-4 Player Simultaneous Standings Strip */}
          <div className="vj-race-strip" aria-label="同屏竞速选手状态">
            {hud.standings.map((p) => (
              <div
                key={p.phoneId}
                className={`vj-runner-chip ${!p.alive ? 'is-dead' : ''} ${p.isCharging ? 'is-charging' : ''}`}
                style={{ borderColor: p.accentColor }}
              >
                <span className="vj-runner-emoji">
                  {ANIMAL_EMOJI_MAP[p.animal]}
                </span>
                <div className="vj-runner-info">
                  <span className="vj-runner-name">
                    P{p.slot} {p.nickname}
                  </span>
                  <span className="vj-runner-stat">
                    {p.distanceM.toFixed(1)}m · {p.blocksCleared}块
                    {p.comboTier > 0 ? ` · ${COMBO_TIER_LABELS[p.comboTier]}` : ''}
                    {p.hasShield ? ' 🛡️' : ''}
                  </span>
                </div>
              </div>
            ))}
            {hud.waitingCount > 0 && (
              <div className="vj-waiting-chip">
                +{hud.waitingCount} 候场中
              </div>
            )}
          </div>

          {/* Top-Right: Leaderboard + Multi-Phone QR + Optional Local Co-Play + In-Round Restart */}
          <div className="vj-hud-top-right">
            <button
              type="button"
              className="zoo-pill zoo-pill-cream"
              onClick={() => {
                setLeaderboard(loadLeaderboard());
                setBoardModalOpen(true);
              }}
            >
              🏆 远距榜 ({leaderboard.length})
            </button>

            <button
              type="button"
              className={`zoo-pill ${phoneCount > 0 ? 'zoo-pill-green' : 'zoo-pill-blue'}`}
              onClick={() => setQrModalOpen(true)}
            >
              📱 {phoneCount > 0 ? `手机麦 (${phoneCount}台)` : '扫码多麦'}
            </button>

            {hud.localCoPlayAvailable && (
              <button
                type="button"
                className="zoo-pill zoo-pill-orange"
                onClick={handleEnableLocalCoPlay}
              >
                + 本机同玩
              </button>
            )}

            {hud.phase === 'playing' && (
              <button
                type="button"
                className="zoo-pill"
                onClick={handleRestartRound}
              >
                🔄 重开
              </button>
            )}

            <button
              type="button"
              className="zoo-pill zoo-pill-cream"
              onClick={() => void toggleFullscreen()}
              aria-pressed={isFullscreen}
              aria-label={isFullscreen ? '退出全屏' : '全屏游玩'}
            >
              <FullscreenToggleIcon active={isFullscreen} />
              <span>{isFullscreen ? '退出' : '全屏'}</span>
            </button>
          </div>
        </div>

        {/* Bottom Controls: Animal Picker (when LOCAL active) + Hold-to-Charge Button */}
        <div className="vj-hud-bottom">
          <div className="vj-bottom-left">
            {localRunnerInRound && (
              <div className="vj-animal-strip" role="tablist" aria-label="切换本机萌宠">
                {ANIMAL_LIST.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={localAnimal === a.id}
                    className={`vj-animal-chip ${localAnimal === a.id ? 'active' : ''}`}
                    onClick={() => handleSelectLocalAnimal(a.id)}
                  >
                    <span>{a.emoji}</span>
                    <span>{a.name}</span>
                  </button>
                ))}
              </div>
            )}

            <p className="vj-bottom-tip">
              {hud.showTutorialTip
                ? '✨ 新手前 2 跳带抛物虚线引导：对着麦拉长音“啊——”或按住右侧按钮蓄力，闭嘴即跳！'
                : '🔥 连续过关 3/6/10 块进化屁股着火→风火飞轮（赠喷火救场）→彩虹火箭！'}
            </p>
          </div>

          {localRunnerInRound && hud.phase === 'playing' && (
            <button
              type="button"
              className={`vj-hold-btn ${isHoldingManual ? 'is-holding' : ''}`}
              onPointerDown={handleManualHoldDown}
              onPointerUp={handleManualHoldUp}
              onPointerLeave={handleManualHoldUp}
              onPointerCancel={handleManualHoldUp}
            >
              {isHoldingManual
                ? `🔥 蓄力中 ${hud.activeChargeSec.toFixed(2)}s（松手起跳!）`
                : '🎙️ 按住蓄力起跳（免开麦也可玩）'}
            </button>
          )}
        </div>
      </div>
      )}

      {/* Game Over Podium & Local Cached Distance Leaderboard Modal */}
      {hasStarted && hud.phase === 'gameover' && (
        <div
          className="vj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="本局结算与本机远距排行榜"
        >
          <div className="vj-podium-card">
            <div className="vj-podium-header">
              <h2 className="vj-podium-title">🏁 本局跑酷结算 · 最远 {hud.leaderDistanceM.toFixed(1)}m</h2>
              <button
                type="button"
                className="toon-btn toon-btn-green"
                onClick={handleRestartRound}
              >
                🔄 再来一局
              </button>
            </div>

            {/* This-Round Podium with Slapstick Death Epitaph Stamps */}
            <div className="vj-podium-list">
              {hud.standings.map((p) => (
                <div key={p.phoneId} className="vj-podium-row">
                  <div className="vj-podium-rank">#{p.rank}</div>
                  <div className="vj-podium-avatar" style={{ background: p.accentColor }}>
                    {ANIMAL_EMOJI_MAP[p.animal]}
                  </div>
                  <div className="vj-podium-meta">
                    <div className="vj-podium-name-row">
                      <strong>{p.nickname}</strong>
                      <span className="vj-podium-dist">{p.distanceM.toFixed(1)} 米</span>
                      <span className="vj-podium-sub">
                        跳过 {p.blocksCleared} 块 · 最高连击 {p.maxStreak}
                      </span>
                    </div>
                    {p.deathEpitaph && (
                      <div className="vj-epitaph-stamp">{p.deathEpitaph}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Zero-Typing 1-Tap Seat Tag Switcher for Local Car Player */}
            {localRunnerInRound && (
              <div className="vj-seat-bar">
                <span className="vj-seat-label">一键署名入榜：</span>
                {CAR_SEAT_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`vj-seat-chip ${localSeatTag === tag ? 'active' : ''}`}
                    onClick={() => handleSelectLocalSeatTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            {/* Top Local Cached Leaderboard Preview */}
            <div className="vj-board-section">
              <div className="vj-board-head">
                <strong>🏆 本机缓存历史远距榜（Top {Math.min(5, leaderboard.length)} / {leaderboard.length}）</strong>
                <button
                  type="button"
                  className="vj-mini-link"
                  onClick={() => setBoardModalOpen(true)}
                >
                  查看全部 Top 20 →
                </button>
              </div>
              <div className="vj-board-table">
                {leaderboard.slice(0, 5).map((item, idx) => (
                  <div key={item.id} className="vj-board-row">
                    <span className="vj-board-idx">#{idx + 1}</span>
                    <span className="vj-board-player">
                      {ANIMAL_EMOJI_MAP[item.animal]} {item.nickname}
                    </span>
                    <span className="vj-board-epitaph">{item.epitaph}</span>
                    <strong className="vj-board-dist">{item.distanceM.toFixed(1)}m</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Top-20 Local Leaderboard Modal */}
      {boardModalOpen && (
        <div
          className="vj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="本机缓存远距总榜"
          onClick={() => setBoardModalOpen(false)}
        >
          <div className="vj-podium-card" onClick={(e) => e.stopPropagation()}>
            <div className="vj-podium-header">
              <h2 className="vj-podium-title">🏆 本机缓存远距总榜（Top 20）</h2>
              <button
                type="button"
                className="zoo-qr-close"
                onClick={() => setBoardModalOpen(false)}
                aria-label="关闭排行榜"
              >
                ✕
              </button>
            </div>

            {leaderboard.length === 0 ? (
              <p className="zoo-qr-note">
                暂无历史记录，开嗓跳出第一局成绩就会自动缓存在本机！
              </p>
            ) : (
              <div className="vj-board-table vj-board-scroll">
                {leaderboard.map((item, idx) => (
                  <div key={item.id} className="vj-board-row">
                    <span className="vj-board-idx">#{idx + 1}</span>
                    <span className="vj-board-player">
                      {ANIMAL_EMOJI_MAP[item.animal]} {item.nickname}
                    </span>
                    <span className="vj-board-epitaph">
                      {item.blocksCleared}块 · {item.epitaph}
                    </span>
                    <strong className="vj-board-dist">{item.distanceM.toFixed(1)}m</strong>
                  </div>
                ))}
              </div>
            )}

            <div className="zoo-egg-footer">
              <span className="zoo-qr-note">
                成绩离线保存在当前车机浏览器缓存中（localStorage）
              </span>
              <button
                type="button"
                className="toon-btn toon-btn-white"
                onClick={handleClearLeaderboard}
                disabled={leaderboard.length === 0}
              >
                🗑️ 清空榜单
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Phone QR Pairing & Local Mic Modal */}
      {qrModalOpen && (
        <div
          className={!hasStarted ? 'zoo-qr-modal cover-pairing' : 'zoo-qr-modal'}
          role="dialog"
          aria-modal="true"
          aria-label="多手机无线喊麦扫码配对"
          onKeyDown={(event) => { if (event.key === 'Escape') setQrModalOpen(false); }}
          onClick={() => setQrModalOpen(false)}
        >
          <div className="zoo-qr-card" onClick={(e) => e.stopPropagation()}>
            <div className="zoo-qr-header">
              <h2 className="zoo-qr-title">📱 1–4 台手机扫码同屏喊麦</h2>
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
                    alt="声浪跳跳乐多手机扫码二维码"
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
                    className={`zoo-qr-line-pill ${line.status === 'connected' ? 'on' : ''}`}
                  >
                    <i />
                    {line.label}
                  </span>
                ))}
              </div>

              <p className="zoo-qr-note">
                {phoneCount >= 2
                  ? `已连 ${phoneCount} 台手机，靠近自己的手机喊一喊！`
                  : phoneCount === 1
                    ? '已连 1 台手机，其他小伙伴也可以扫码加入！'
                    : '用手机扫码，再按提示开启麦克风。最多 4 人一起跳！'}
              </p>

              {!hasStarted && (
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
                  className={`toon-btn ${micStatus === 'active' ? 'toon-btn-orange' : 'toon-btn-green'}`}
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
