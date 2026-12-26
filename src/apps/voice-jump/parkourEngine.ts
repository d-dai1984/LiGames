import type { CarPlayerStanding } from '../../systems/audio/RemoteMicBridge';
import {
  BULLSEYE_MAX_M,
  BULLSEYE_WIDTH_RATIO,
  computeJumpDistanceMeters,
  computeSuggestedChargeSec,
  DEATH_EPITAPHS,
  JELLY_SAFE_HALF_RATIO,
  LATE_JOIN_CUTOFF_M,
  MAX_PLAYERS,
  PLAYER_SLOT_PRESETS,
  REMOTE_RESTART_COOLDOWN_SEC,
  STANDARD_EDGE_MARGIN_M,
  STORM_COUNTDOWN_SEC,
  STORM_LAG_THRESHOLD_M,
  type BlockArchetype,
  type ComboTier,
  type DeathReason,
  type JumperAnimalId,
} from './types';

export interface ParkourBlock {
  index: number;
  x: number;
  width: number;
  archetype: BlockArchetype;
  accentHueIndex: number;
  squash: number;
  bullseyePulse: number;
}

export type RunnerMotionState =
  | 'idle'
  | 'charging'
  | 'jumping'
  | 'settling'
  | 'stumbling'
  | 'rescuing'
  | 'dying'
  | 'dead';

export interface ParkourRunnerState {
  actorId: string;
  isLocal: boolean;
  slot: 1 | 2 | 3 | 4;
  nickname: string;
  animal: JumperAnimalId;
  accentColor: string;
  laneOffsetY: number;
  laneOffsetZ: number;
  state: RunnerMotionState;
  alive: boolean;
  hasJumped: boolean;
  currentBlockIndex: number;
  worldX: number;
  worldY: number;
  distanceM: number;
  blocksCleared: number;
  streak: number;
  maxStreak: number;
  comboTier: ComboTier;
  hasShield: boolean;
  isLastLandingBullseye: boolean;
  showTutorialGuide: boolean;
  chargeSec: number;
  chargeNormalized: number;
  flightProgress: number;
  flightStartX: number;
  flightTargetX: number;
  flightArcHeight: number;
  flightDuration: number;
  stateTimerSec: number;
  stateDurationSec: number;
  settleFromX: number;
  settleToX: number;
  stormWarningSec: number | null;
  nextGapHintSec: number | null;
  deathReason: DeathReason | null;
  deathEpitaph: string | null;
  comicBubbleText: string | null;
  comicBubbleTimerSec: number;
}

export interface ParkourCameraTarget {
  camX: number;
  camY: number;
  camZ: number;
}

export type ParkourEventKind =
  | 'jump'
  | 'bullseye'
  | 'safe'
  | 'stumble'
  | 'rescue'
  | 'death'
  | 'gameover';

export interface ParkourEngineEvent {
  kind: ParkourEventKind;
  actorId: string;
  blockIndex?: number;
  comboTier?: ComboTier;
  deathReason?: DeathReason;
}

export interface ParkourFrameSnapshot {
  phase: 'playing' | 'gameover';
  roundNumber: number;
  blocks: readonly ParkourBlock[];
  runners: readonly ParkourRunnerState[];
  waitingPhoneIds: readonly string[];
  leaderDistanceM: number;
  camera: ParkourCameraTarget;
  restartCooldownSec: number;
  localCoPlayAvailable: boolean;
}

export interface ArcSamplePoint {
  x: number;
  y: number;
}

const STANDARD_ARCHETYPES: readonly BlockArchetype[] = [
  'toy-brick',
  'cheese-wedge',
  'vinyl-speaker',
  'camping-cooler',
];

const SETTLE_DURATION_SEC = 0.16;
const STUMBLE_DURATION_SEC = 0.32;
const RESCUE_DURATION_SEC = 0.45;
const DEATH_DURATION_SEC = 1.2;

export function computeArcHeight(distanceMeters: number): number {
  return 1.35 + Math.max(0.4, distanceMeters) * 0.22;
}

export function sampleTutorialArcPoints(
  startX: number,
  distanceMeters: number,
  segments = 10,
): ArcSamplePoint[] {
  const count = Math.max(2, Math.floor(segments));
  const arcH = computeArcHeight(distanceMeters);
  const pts: ArcSamplePoint[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    pts.push({
      x: startX + distanceMeters * t,
      y: 4 * arcH * t * (1 - t),
    });
  }
  return pts;
}

export function computeParkourCameraTarget(
  leaderX: number,
  minAliveX: number,
  aliveCount: number,
): ParkourCameraTarget {
  const spread =
    aliveCount >= 2 ? Math.max(0, Math.min(STORM_LAG_THRESHOLD_M, leaderX - minAliveX)) : 0;
  const t = spread / STORM_LAG_THRESHOLD_M;
  const camZ = 11.5 + t * 4.0;
  const camX = leaderX + 2.8 - t * 2.0;
  const camY = 1.65 + t * 0.35;
  return { camX, camY, camZ };
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function comboTierFromStreak(streak: number): ComboTier {
  if (streak >= 10) return 3;
  if (streak >= 6) return 2;
  if (streak >= 3) return 1;
  return 0;
}

interface WaitingPhoneProfile {
  phoneId: string;
  nickname?: string;
  animal?: JumperAnimalId;
}

export class ParkourRaceEngine {
  private rngState: number;
  private roundNumber = 1;
  private phase: 'playing' | 'gameover' = 'playing';
  private blocks: ParkourBlock[] = [];
  private runners: ParkourRunnerState[] = [];
  private waitingPhones: WaitingPhoneProfile[] = [];
  private localPinned = false;
  private localAnimal: JumperAnimalId = 'marmot';
  private localNickname = '主驾';
  private restartCooldownSec = 0;
  private leaderDistanceM = 0;
  private cameraTarget: ParkourCameraTarget = { camX: 2.8, camY: 1.65, camZ: 11.5 };
  private readonly pendingEvents: ParkourEngineEvent[] = [];

  constructor(seed = Date.now() & 0x7fffffff) {
    this.rngState = Math.max(1, seed % 2147483647);
    this.initTrack();
    this.spawnLocalRunner();
  }

  private nextRand(): number {
    this.rngState = (this.rngState * 16807) % 2147483647;
    return (this.rngState - 1) / 2147483646;
  }

  private initTrack(): void {
    this.blocks = [
      {
        index: 0,
        x: 0,
        width: 2.6,
        archetype: 'toy-brick',
        accentHueIndex: 0,
        squash: 0,
        bullseyePulse: 0,
      },
    ];
    this.ensureBlocksUpTo(18);
  }

  ensureBlocksUpTo(targetIndex: number): void {
    while (this.blocks.length <= targetIndex) {
      const idx = this.blocks.length;
      const prev = this.blocks[idx - 1];
      const r1 = this.nextRand();
      const r2 = this.nextRand();
      const r3 = this.nextRand();

      let width: number;
      let gap: number;
      let archetype: BlockArchetype;

      if (idx <= 2) {
        // Tutorial blocks #1-#2: generous width, friendly moderate gap
        width = 2.4 + r1 * 0.12;
        gap = 3.6 + r2 * 0.8;
        archetype = idx === 1 ? 'cheese-wedge' : 'vinyl-speaker';
      } else if (idx <= 10) {
        // Progressive ramp blocks #3-#10
        const prog = (idx - 2) / 8;
        width = 2.2 - prog * 0.45 + (r1 - 0.5) * 0.2;
        gap = 3.45 + prog * 2.4 + r2 * 1.1;
        archetype = STANDARD_ARCHETYPES[Math.floor(r3 * STANDARD_ARCHETYPES.length)];
      } else {
        // Late-game precision blocks #11+ with jelly-pudding mix
        const prog = Math.min(1, (idx - 10) / 18);
        width = 1.75 - prog * 0.35 + (r1 - 0.5) * 0.18;
        gap = 3.7 + prog * 2.8 + r2 * 1.9;
        const allowJelly = prev.archetype !== 'jelly-pudding';
        if (allowJelly && r3 < 0.34) {
          archetype = 'jelly-pudding';
          // Ensure jelly pudding has a readable caramel cap
          width = Math.max(1.55, width);
        } else {
          archetype = STANDARD_ARCHETYPES[Math.floor(r3 * STANDARD_ARCHETYPES.length)];
        }
      }

      width = Math.max(1.3, Math.min(2.55, Math.round(width * 100) / 100));
      gap = Math.max(3.4, Math.min(8.4, Math.round(gap * 100) / 100));

      this.blocks.push({
        index: idx,
        x: Math.round((prev.x + gap) * 100) / 100,
        width,
        archetype,
        accentHueIndex: idx % 5,
        squash: 0,
        bullseyePulse: 0,
      });
    }
  }

  private getNextFreeSlot(): (1 | 2 | 3 | 4) | null {
    const used = new Set(this.runners.map((r) => r.slot));
    for (const preset of PLAYER_SLOT_PRESETS) {
      if (!used.has(preset.slot)) return preset.slot;
    }
    return null;
  }

  private createRunner(
    actorId: string,
    isLocal: boolean,
    slot: 1 | 2 | 3 | 4,
    animalOverride?: JumperAnimalId,
    nicknameOverride?: string,
  ): ParkourRunnerState {
    const preset = PLAYER_SLOT_PRESETS[slot - 1];
    const nextBlock = this.blocks[1];
    const firstGap = nextBlock ? nextBlock.x : 4.0;
    return {
      actorId,
      isLocal,
      slot,
      nickname: nicknameOverride?.trim() || (isLocal ? this.localNickname : preset.defaultNickname),
      animal: animalOverride ?? (isLocal ? this.localAnimal : preset.defaultAnimal),
      accentColor: preset.accentColor,
      laneOffsetY: preset.laneOffsetY,
      laneOffsetZ: preset.laneOffsetZ,
      state: 'idle',
      alive: true,
      hasJumped: false,
      currentBlockIndex: 0,
      worldX: 0,
      worldY: 0,
      distanceM: 0,
      blocksCleared: 0,
      streak: 0,
      maxStreak: 0,
      comboTier: 0,
      hasShield: false,
      isLastLandingBullseye: false,
      showTutorialGuide: true,
      chargeSec: 0,
      chargeNormalized: 0,
      flightProgress: 0,
      flightStartX: 0,
      flightTargetX: 0,
      flightArcHeight: 1.5,
      flightDuration: 0.48,
      stateTimerSec: 0,
      stateDurationSec: 0,
      settleFromX: 0,
      settleToX: 0,
      stormWarningSec: null,
      nextGapHintSec: round1(computeSuggestedChargeSec(firstGap)),
      deathReason: null,
      deathEpitaph: null,
      comicBubbleText: null,
      comicBubbleTimerSec: 0,
    };
  }

  private spawnLocalRunner(): void {
    if (this.runners.some((r) => r.isLocal)) return;
    const slot = this.getNextFreeSlot();
    if (slot === null) return;
    this.runners.push(
      this.createRunner('LOCAL', true, slot, this.localAnimal, this.localNickname),
    );
    this.runners.sort((a, b) => a.slot - b.slot);
  }

  setLocalProfile(update: { animal?: JumperAnimalId; nickname?: string }): void {
    if (update.animal) this.localAnimal = update.animal;
    if (update.nickname?.trim()) this.localNickname = update.nickname.trim();
    const local = this.runners.find((r) => r.isLocal);
    if (local) {
      if (update.animal) local.animal = update.animal;
      if (update.nickname?.trim()) local.nickname = update.nickname.trim();
    }
  }

  enableLocalCoPlay(): boolean {
    this.localPinned = true;
    if (this.runners.some((r) => r.isLocal)) return true;
    if (this.leaderDistanceM >= LATE_JOIN_CUTOFF_M || this.runners.length >= MAX_PLAYERS) {
      return false;
    }
    this.spawnLocalRunner();
    return true;
  }

  ensurePhonePlayer(
    phoneId: string,
    profile?: { nickname?: string; animal?: JumperAnimalId },
  ): void {
    const existing = this.runners.find((r) => r.actorId === phoneId);
    if (existing) {
      if (profile?.nickname?.trim()) {
        existing.nickname = Array.from(profile.nickname.trim()).slice(0, 16).join('');
      }
      if (profile?.animal) {
        existing.animal = profile.animal;
      }
      return;
    }

    // Update existing waiting profile if already queued
    const waiting = this.waitingPhones.find((w) => w.phoneId === phoneId);
    if (waiting) {
      if (profile?.nickname?.trim()) waiting.nickname = profile.nickname.trim();
      if (profile?.animal) waiting.animal = profile.animal;
      return;
    }

    // Auto-yield idle LOCAL (0.0m, hasn't jumped, not explicitly pinned) to first phone!
    const localIdx = this.runners.findIndex((r) => r.isLocal);
    if (
      localIdx >= 0 &&
      !this.localPinned &&
      !this.runners[localIdx].hasJumped &&
      this.runners[localIdx].worldX === 0 &&
      this.phase === 'playing'
    ) {
      const slot = this.runners[localIdx].slot;
      this.runners[localIdx] = this.createRunner(
        phoneId,
        false,
        slot,
        profile?.animal,
        profile?.nickname,
      );
      return;
    }

    // Join live if within 10m cutoff and free slot exists
    if (
      this.phase === 'playing' &&
      this.leaderDistanceM < LATE_JOIN_CUTOFF_M &&
      this.runners.length < MAX_PLAYERS
    ) {
      const slot = this.getNextFreeSlot();
      if (slot !== null) {
        this.runners.push(
          this.createRunner(phoneId, false, slot, profile?.animal, profile?.nickname),
        );
        this.runners.sort((a, b) => a.slot - b.slot);
        return;
      }
    }

    // Otherwise queue for next round
    this.waitingPhones.push({
      phoneId,
      nickname: profile?.nickname?.trim(),
      animal: profile?.animal,
    });
  }

  setRunnerChargeVisual(actorId: string, isCharging: boolean, chargeSec: number): void {
    const r = this.runners.find((item) => item.actorId === actorId);
    if (!r || !r.alive) return;
    if (r.state === 'idle' || r.state === 'charging') {
      r.state = isCharging ? 'charging' : 'idle';
      r.chargeSec = isCharging ? Math.max(0, chargeSec) : 0;
      r.chargeNormalized = Math.min(1, r.chargeSec / 2.2);
      const block = this.blocks[r.currentBlockIndex];
      if (block) {
        block.squash = Math.max(block.squash, r.chargeNormalized * 0.28);
      }
    }
  }

  triggerJump(actorId: string, chargeSec: number): boolean {
    if (this.phase !== 'playing') return false;
    const r = this.runners.find((item) => item.actorId === actorId);
    if (!r || !r.alive) return false;
    if (r.state !== 'idle' && r.state !== 'charging' && r.state !== 'stumbling') {
      return false;
    }

    const distance = computeJumpDistanceMeters(chargeSec);
    const flightDuration = Math.max(0.42, Math.min(0.62, 0.42 + (distance / 10) * 0.2));
    r.state = 'jumping';
    r.hasJumped = true;
    r.chargeSec = 0;
    r.chargeNormalized = 0;
    r.flightProgress = 0;
    r.flightStartX = r.worldX;
    r.flightTargetX = r.worldX + distance;
    r.flightArcHeight = computeArcHeight(distance);
    r.flightDuration = flightDuration;
    r.isLastLandingBullseye = false;
    r.comicBubbleText = null;
    r.comicBubbleTimerSec = 0;

    this.pendingEvents.push({ kind: 'jump', actorId: r.actorId });
    return true;
  }

  triggerOvercharge(actorId: string): boolean {
    if (this.phase !== 'playing') return false;
    const r = this.runners.find((item) => item.actorId === actorId);
    if (!r || !r.alive) return false;
    if (r.state !== 'idle' && r.state !== 'charging') return false;
    r.hasJumped = true;
    this.enterDeath(r, 'overcharge-glass');
    return true;
  }

  pruneDisconnectedPhones(livePhoneIds: ReadonlySet<string>): boolean {
    let changed = false;
    const prevWaitingLen = this.waitingPhones.length;
    this.waitingPhones = this.waitingPhones.filter((w) => livePhoneIds.has(w.phoneId));
    if (this.waitingPhones.length !== prevWaitingLen) changed = true;

    const keptRunners: ParkourRunnerState[] = [];
    for (const r of this.runners) {
      if (r.isLocal || livePhoneIds.has(r.actorId)) {
        keptRunners.push(r);
        continue;
      }

      // Disconnected non-local phone
      if (!r.hasJumped && r.worldX === 0 && this.phase === 'playing') {
        changed = true;
        continue; // Drop idle phone completely
      }

      if (r.alive) {
        r.alive = false;
        r.state = 'dead';
        r.chargeSec = 0;
        r.chargeNormalized = 0;
        r.stormWarningSec = null;
        r.deathReason = 'storm-swept';
        r.deathEpitaph = '📴 手机掉线·被信号黑洞吸走';
        r.comicBubbleText = '📴 掉线啦!';
        r.comicBubbleTimerSec = 1.0;
        this.pendingEvents.push({
          kind: 'death',
          actorId: r.actorId,
          deathReason: 'storm-swept',
        });
        changed = true;
      }
      keptRunners.push(r);
    }

    this.runners = keptRunners;
    if (this.runners.length === 0 && this.phase === 'playing') {
      this.spawnLocalRunner();
      changed = true;
    }

    if (changed) {
      this.checkGameOver();
    }
    return changed;
  }

  skipDeathAnimation(): void {
    if (this.runners.length !== 1) return;
    const r = this.runners[0];
    if (r && r.state === 'dying') {
      r.state = 'dead';
      r.stateTimerSec = r.stateDurationSec;
      this.checkGameOver();
    }
  }

  canAcceptRemoteRestart(): boolean {
    return this.phase === 'gameover' && this.restartCooldownSec <= 0;
  }

  resetRound(
    nextSeed = (this.rngState + 7919) & 0x7fffffff,
    livePhoneIds?: ReadonlySet<string>,
  ): void {
    this.rngState = Math.max(1, nextSeed % 2147483647);
    this.roundNumber += 1;
    this.phase = 'playing';
    this.restartCooldownSec = 0;
    this.leaderDistanceM = 0;
    this.pendingEvents.length = 0;
    this.initTrack();

    // Preserve ONLY live phone participants + promote live waiting phones up to MAX_PLAYERS
    const phoneParticipants: WaitingPhoneProfile[] = this.runners
      .filter((r) => !r.isLocal && (!livePhoneIds || livePhoneIds.has(r.actorId)))
      .map((r) => ({
        phoneId: r.actorId,
        nickname: r.nickname,
        animal: r.animal,
      }));

    for (const w of this.waitingPhones) {
      if (
        (!livePhoneIds || livePhoneIds.has(w.phoneId)) &&
        !phoneParticipants.some((p) => p.phoneId === w.phoneId)
      ) {
        phoneParticipants.push(w);
      }
    }
    this.waitingPhones = [];

    this.runners = [];
    for (const p of phoneParticipants) {
      if (this.runners.length >= MAX_PLAYERS) {
        this.waitingPhones.push(p);
        continue;
      }
      const slot = this.getNextFreeSlot();
      if (slot !== null) {
        this.runners.push(this.createRunner(p.phoneId, false, slot, p.animal, p.nickname));
      }
    }

    if (this.runners.length === 0 || (this.localPinned && this.runners.length < MAX_PLAYERS)) {
      this.spawnLocalRunner();
    }

    this.cameraTarget = { camX: 2.8, camY: 1.65, camZ: 11.5 };
  }

  step(rawDt: number): void {
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(0.05, rawDt) : 0;
    if (dt === 0) return;

    // Decay block visual squash & bullseye pulse
    for (const b of this.blocks) {
      if (b.squash > 0) {
        b.squash = Math.max(0, b.squash - dt * 2.4);
      }
      if (b.bullseyePulse > 0) {
        b.bullseyePulse = Math.max(0, b.bullseyePulse - dt * 1.8);
      }
    }

    if (this.phase === 'gameover') {
      if (this.restartCooldownSec > 0) {
        this.restartCooldownSec = Math.max(0, this.restartCooldownSec - dt);
      }
      return;
    }

    let maxAliveBlockIdx = 0;
    for (const r of this.runners) {
      if (r.comicBubbleTimerSec > 0) {
        r.comicBubbleTimerSec = Math.max(0, r.comicBubbleTimerSec - dt);
        if (r.comicBubbleTimerSec === 0) {
          r.comicBubbleText = null;
        }
      }

      if (r.state === 'jumping') {
        r.flightProgress = Math.min(1, r.flightProgress + dt / r.flightDuration);
        const t = r.flightProgress;
        r.worldX = r.flightStartX + (r.flightTargetX - r.flightStartX) * t;
        r.worldY = 4 * r.flightArcHeight * t * (1 - t);
        if (r.flightProgress >= 1) {
          r.worldY = 0;
          this.resolveLanding(r);
        }
      } else if (r.state === 'settling') {
        r.stateTimerSec += dt;
        const p = Math.min(1, r.stateTimerSec / r.stateDurationSec);
        const eased = 1 - (1 - p) * (1 - p);
        r.worldX = r.settleFromX + (r.settleToX - r.settleFromX) * eased;
        r.worldY = Math.sin(p * Math.PI) * 0.14;
        if (p >= 1) {
          r.worldX = r.settleToX;
          r.worldY = 0;
          r.state = 'idle';
        }
      } else if (r.state === 'stumbling') {
        r.stateTimerSec += dt;
        const p = Math.min(1, r.stateTimerSec / r.stateDurationSec);
        r.worldX = r.settleFromX + (r.settleToX - r.settleFromX) * p;
        r.worldY = Math.sin(p * Math.PI) * 0.18;
        if (p >= 1) {
          r.worldX = r.settleToX;
          r.worldY = 0;
          r.state = 'idle';
        }
      } else if (r.state === 'rescuing') {
        r.stateTimerSec += dt;
        const p = Math.min(1, r.stateTimerSec / r.stateDurationSec);
        const eased = 1 - Math.pow(1 - p, 3);
        r.worldX = r.settleFromX + (r.settleToX - r.settleFromX) * eased;
        r.worldY = Math.sin(p * Math.PI) * 1.15;
        if (p >= 1) {
          r.worldX = r.settleToX;
          r.worldY = 0;
          r.state = 'idle';
        }
      } else if (r.state === 'dying') {
        r.stateTimerSec += dt;
        if (r.stateTimerSec >= r.stateDurationSec) {
          r.state = 'dead';
        }
      }

      if (r.alive) {
        maxAliveBlockIdx = Math.max(maxAliveBlockIdx, r.currentBlockIndex);
      }
    }

    this.ensureBlocksUpTo(maxAliveBlockIdx + 14);

    // Update confirmed leader distance strictly from landed block distances
    let confirmedLeaderM = 0;
    for (const r of this.runners) {
      if (r.distanceM > confirmedLeaderM) confirmedLeaderM = r.distanceM;
    }
    this.leaderDistanceM = confirmedLeaderM;

    // Update next gap hints, dynamic camera, and 10m / 5s storm-cloud elimination
    const aliveRunners = this.runners.filter((r) => r.alive);
    if (aliveRunners.length > 0) {
      let maxX = aliveRunners[0].worldX;
      let minX = aliveRunners[0].worldX;
      for (const r of aliveRunners) {
        if (r.worldX > maxX) maxX = r.worldX;
        if (r.worldX < minX) minX = r.worldX;
      }
      this.cameraTarget = computeParkourCameraTarget(maxX, minX, aliveRunners.length);

      for (const r of aliveRunners) {
        const curBlock = this.blocks[r.currentBlockIndex];
        const nextBlock = this.blocks[r.currentBlockIndex + 1];
        if (curBlock && nextBlock) {
          r.nextGapHintSec = round1(computeSuggestedChargeSec(nextBlock.x - curBlock.x));
        }

        if (aliveRunners.length >= 2 && maxX - r.worldX > STORM_LAG_THRESHOLD_M) {
          if (r.stormWarningSec === null) {
            r.stormWarningSec = STORM_COUNTDOWN_SEC;
          } else {
            r.stormWarningSec = Math.max(0, r.stormWarningSec - dt);
            if (r.stormWarningSec <= 0) {
              this.enterDeath(r, 'storm-swept');
            }
          }
        } else {
          r.stormWarningSec = null;
        }
      }
    }

    this.checkGameOver();
  }

  private resolveLanding(r: ParkourRunnerState): void {
    const xLand = r.flightTargetX;
    const currentBlock = this.blocks[r.currentBlockIndex];

    // Case A: Landed back on current block (harmless stumble)
    if (
      currentBlock &&
      Math.abs(xLand - currentBlock.x) <= currentBlock.width * 0.5 - 0.08
    ) {
      r.state = 'stumbling';
      r.stateTimerSec = 0;
      r.stateDurationSec = STUMBLE_DURATION_SEC;
      r.settleFromX = xLand;
      r.settleToX = currentBlock.x;
      r.comicBubbleText = '哎呀 喊短啦~';
      r.comicBubbleTimerSec = 0.7;
      currentBlock.squash = 0.22;
      this.pendingEvents.push({
        kind: 'stumble',
        actorId: r.actorId,
        blockIndex: currentBlock.index,
      });
      return;
    }

    // Find nearest forward block (index > currentBlockIndex)
    let closestForward: ParkourBlock | null = null;
    let bestDist = Infinity;
    for (let i = r.currentBlockIndex + 1; i < this.blocks.length; i += 1) {
      const candidate = this.blocks[i];
      const dist = Math.abs(xLand - candidate.x);
      if (dist < bestDist) {
        bestDist = dist;
        closestForward = candidate;
      }
      if (candidate.x - candidate.width > xLand + 4) {
        break;
      }
    }

    if (!closestForward) {
      this.handleMissOrRescue(r, xLand, this.blocks[r.currentBlockIndex + 1] ?? currentBlock, 'midair-coyote');
      return;
    }

    const offset = xLand - closestForward.x;
    const absOffset = Math.abs(offset);
    const halfW = closestForward.width * 0.5;
    const isJelly = closestForward.archetype === 'jelly-pudding';
    const safeHalf = isJelly
      ? closestForward.width * JELLY_SAFE_HALF_RATIO
      : halfW - STANDARD_EDGE_MARGIN_M;
    const bullseyeHalf = Math.min(BULLSEYE_MAX_M, closestForward.width * BULLSEYE_WIDTH_RATIO);

    if (absOffset <= safeHalf) {
      const isBullseye = absOffset <= bullseyeHalf;
      const blocksGained = closestForward.index - r.currentBlockIndex;
      const streakDelta = isBullseye ? blocksGained + 1 : blocksGained;

      r.currentBlockIndex = closestForward.index;
      r.blocksCleared += blocksGained;
      r.streak += streakDelta;
      if (r.streak > r.maxStreak) r.maxStreak = r.streak;
      r.comboTier = comboTierFromStreak(r.streak);
      if (r.comboTier >= 2) {
        r.hasShield = true;
      }
      r.isLastLandingBullseye = isBullseye;
      r.showTutorialGuide = r.currentBlockIndex < 2;
      r.distanceM = round1(closestForward.x);
      r.state = 'settling';
      r.stateTimerSec = 0;
      r.stateDurationSec = SETTLE_DURATION_SEC;
      r.settleFromX = xLand;
      r.settleToX = closestForward.x;
      r.stormWarningSec = null;

      closestForward.squash = isJelly ? 0.42 : 0.25;
      if (isBullseye) {
        closestForward.bullseyePulse = 1.0;
        r.comicBubbleText =
          r.comboTier === 3
            ? '🚀 彩虹音浪暴走!!'
            : r.comboTier === 2
              ? '🛞 完美红心·风火飞轮!'
              : '🎯 完美中心 +2!';
        r.comicBubbleTimerSec = 0.95;
      } else if (r.streak === 3) {
        r.comicBubbleText = '🔥 屁股着火啦!';
        r.comicBubbleTimerSec = 0.95;
      } else if (r.streak === 6) {
        r.comicBubbleText = '🛞 脚踩风火轮 + 护体!';
        r.comicBubbleTimerSec = 1.1;
      } else if (r.streak === 10) {
        r.comicBubbleText = '🚀 彩虹音浪火箭起飞!';
        r.comicBubbleTimerSec = 1.1;
      }

      this.pendingEvents.push({
        kind: isBullseye ? 'bullseye' : 'safe',
        actorId: r.actorId,
        blockIndex: closestForward.index,
        comboTier: r.comboTier,
      });
      return;
    }

    // Missed landing: classify slapstick death cause
    let reason: DeathReason = 'midair-coyote';
    if (isJelly && absOffset <= halfW + 0.18) {
      reason = 'jelly-slip';
    } else if (offset < 0 && offset >= -halfW - 0.32) {
      reason = 'edge-scrape';
    } else if (offset > 0 && offset <= halfW + 0.38) {
      reason = 'overshoot-split';
    }

    this.handleMissOrRescue(r, xLand, closestForward, reason);
  }

  private handleMissOrRescue(
    r: ParkourRunnerState,
    xLand: number,
    targetBlock: ParkourBlock,
    deathReason: DeathReason,
  ): void {
    if (r.hasShield && targetBlock) {
      // Fire-Butt Rocket Rescue!
      r.hasShield = false;
      r.streak = 0;
      r.comboTier = 0;
      r.isLastLandingBullseye = false;
      if (targetBlock.index > r.currentBlockIndex) {
        r.blocksCleared += targetBlock.index - r.currentBlockIndex;
        r.currentBlockIndex = targetBlock.index;
        r.distanceM = round1(targetBlock.x);
      }
      r.showTutorialGuide = r.currentBlockIndex < 2;
      r.state = 'rescuing';
      r.stateTimerSec = 0;
      r.stateDurationSec = RESCUE_DURATION_SEC;
      r.settleFromX = xLand;
      r.settleToX = targetBlock.x;
      r.stormWarningSec = null;
      r.comicBubbleText = '🔥 屁股喷火救回一命!';
      r.comicBubbleTimerSec = 1.2;
      this.pendingEvents.push({
        kind: 'rescue',
        actorId: r.actorId,
        blockIndex: targetBlock.index,
      });
      return;
    }

    this.enterDeath(r, deathReason);
  }

  private enterDeath(r: ParkourRunnerState, reason: DeathReason): void {
    r.alive = false;
    r.state = 'dying';
    r.stateTimerSec = 0;
    r.stateDurationSec = DEATH_DURATION_SEC;
    r.chargeSec = 0;
    r.chargeNormalized = 0;
    r.stormWarningSec = null;
    r.deathReason = reason;
    r.deathEpitaph = DEATH_EPITAPHS[reason];
    r.comicBubbleText =
      reason === 'midair-coyote'
        ? '😱 危!!'
        : reason === 'overcharge-glass'
          ? '💥 憋爆啦!!'
          : reason === 'storm-swept'
            ? '⛈️ 救命啊!'
            : '😵 完蛋!';
    r.comicBubbleTimerSec = DEATH_DURATION_SEC;

    this.pendingEvents.push({
      kind: 'death',
      actorId: r.actorId,
      deathReason: reason,
    });
  }

  private checkGameOver(): void {
    if (this.phase === 'gameover') return;
    const allFinished =
      this.runners.length > 0 && this.runners.every((r) => r.state === 'dead');
    if (allFinished) {
      this.phase = 'gameover';
      this.restartCooldownSec = REMOTE_RESTART_COOLDOWN_SEC;
      this.pendingEvents.push({
        kind: 'gameover',
        actorId: this.runners[0]?.actorId ?? 'LOCAL',
      });
    }
  }

  consumeEvents(): ParkourEngineEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents.slice();
    this.pendingEvents.length = 0;
    return copy;
  }

  getRankedStandings(): CarPlayerStanding[] {
    const sorted = [...this.runners].sort((a, b) => {
      if (b.distanceM !== a.distanceM) return b.distanceM - a.distanceM;
      if (b.blocksCleared !== a.blocksCleared) return b.blocksCleared - a.blocksCleared;
      if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
      return a.slot - b.slot;
    });

    return sorted.map((r, idx) => ({
      phoneId: r.actorId,
      slot: r.slot,
      nickname: r.nickname,
      animal: r.animal,
      accentColor: r.accentColor,
      distanceM: r.distanceM,
      blocksCleared: r.blocksCleared,
      streak: r.streak,
      maxStreak: r.maxStreak,
      comboTier: r.comboTier,
      hasShield: r.hasShield,
      alive: r.alive,
      rank: idx + 1,
      isCharging: r.state === 'charging',
      chargeSec: Math.round(r.chargeSec * 100) / 100,
      stormWarningSec:
        r.stormWarningSec !== null ? Math.round(r.stormWarningSec * 10) / 10 : null,
      nextGapHintSec: r.nextGapHintSec,
      deathEpitaph: r.deathEpitaph,
    }));
  }

  getSnapshot(): ParkourFrameSnapshot {
    const hasLocal = this.runners.some((r) => r.isLocal);
    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      blocks: this.blocks,
      runners: this.runners,
      waitingPhoneIds: this.waitingPhones.map((w) => w.phoneId),
      leaderDistanceM: this.leaderDistanceM,
      camera: this.cameraTarget,
      restartCooldownSec: this.restartCooldownSec,
      localCoPlayAvailable:
        !hasLocal &&
        this.phase === 'playing' &&
        this.leaderDistanceM < LATE_JOIN_CUTOFF_M &&
        this.runners.length < MAX_PLAYERS,
    };
  }
}
