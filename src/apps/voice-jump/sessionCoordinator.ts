import type {
  CarRoomStatePacket,
  RemoteMicPacket,
  RemotePlayerPacket,
} from '../../systems/audio/RemoteMicBridge';
import {
  loadLeaderboard,
  recordRoundEntries,
  updateLeaderboardEntryName,
  type LeaderboardEntry,
} from './leaderboardStore';
import {
  ParkourRaceEngine,
  type ParkourEngineEvent,
  type ParkourFrameSnapshot,
} from './parkourEngine';
import { DEATH_EPITAPHS, type JumperAnimalId } from './types';
import { MultiPlayerVoiceRouter } from './voiceChargeRouter';

export interface VoiceJumpCoordinatorOptions {
  seed?: number;
  storage?: Storage;
  startPaused?: boolean;
}

export class VoiceJumpSessionCoordinator {
  readonly engine: ParkourRaceEngine;
  readonly voiceRouter: MultiPlayerVoiceRouter;
  private readonly storage?: Storage;
  private readonly livePhoneIds = new Set<string>();
  private savedEntryIdByActor = new Map<string, string>();
  private roundSaved = false;
  private started: boolean;

  constructor(options: VoiceJumpCoordinatorOptions = {}) {
    this.engine = new ParkourRaceEngine(options.seed);
    this.voiceRouter = new MultiPlayerVoiceRouter();
    this.storage = options.storage;
    this.started = !options.startPaused;
  }

  isStarted(): boolean {
    return this.started;
  }

  startGame(): void {
    this.started = true;
    this.voiceRouter.resetAll();
  }

  returnToCover(): void {
    this.started = false;
    this.resetRound();
  }

  private syncMultiPhoneAntiCrosstalk(): void {
    this.voiceRouter.setMultiPhoneMode(this.livePhoneIds.size >= 2);
  }

  isMultiPhoneAntiCrosstalk(): boolean {
    return this.voiceRouter.isMultiPhoneMode();
  }

  getConnectedPhoneCount(): number {
    return this.livePhoneIds.size;
  }

  /**
   * Synchronizes live phones reported by CarMicReceiver (4.5s heartbeat prune):
   * eliminates disconnected phones so rounds never deadlock and releases stale slots/anti-crosstalk.
   */
  syncLivePhones(ids: readonly string[]): boolean {
    const nextLive = new Set(ids);
    let prunedAny = false;
    for (const prevId of Array.from(this.livePhoneIds)) {
      if (!nextLive.has(prevId)) {
        this.livePhoneIds.delete(prevId);
        this.voiceRouter.removeChannel(prevId);
        prunedAny = true;
      }
    }
    for (const id of nextLive) {
      this.livePhoneIds.add(id);
    }
    const engineChanged = this.engine.pruneDisconnectedPhones(this.livePhoneIds);
    this.syncMultiPhoneAntiCrosstalk();
    return prunedAny || engineChanged;
  }

  handleRemotePlayer(pkt: RemotePlayerPacket): boolean {
    this.livePhoneIds.add(pkt.phoneId);
    this.engine.ensurePhonePlayer(pkt.phoneId, {
      nickname: pkt.nickname,
      animal: pkt.animal,
    });
    this.syncMultiPhoneAntiCrosstalk();

    if (
      pkt.action === 'restart' &&
      this.started &&
      this.engine.canAcceptRemoteRestart()
    ) {
      this.resetRound();
      return true;
    }
    return false;
  }

  ingestRemoteMic(pkt: RemoteMicPacket): void {
    this.livePhoneIds.add(pkt.phoneId);
    this.engine.ensurePhonePlayer(pkt.phoneId);
    this.syncMultiPhoneAntiCrosstalk();
    if (!this.started) {
      return;
    }
    this.voiceRouter.feedDb(pkt.phoneId, pkt.db);
  }

  setLocalManualHold(holding: boolean): void {
    if (!this.started) {
      this.voiceRouter.setManualHold('LOCAL', false);
      return;
    }
    this.voiceRouter.setManualHold('LOCAL', holding);
  }

  enableLocalCoPlay(): boolean {
    return this.engine.enableLocalCoPlay();
  }

  setLocalProfile(update: { animal?: JumperAnimalId; nickname?: string }): void {
    this.engine.setLocalProfile(update);
  }

  renameSavedRoundEntry(actorId: string, newNickname: string): LeaderboardEntry[] {
    if (actorId === 'LOCAL') {
      this.engine.setLocalProfile({ nickname: newNickname });
    }
    const entryId = this.savedEntryIdByActor.get(actorId);
    if (!entryId) {
      return loadLeaderboard(this.storage);
    }
    return updateLeaderboardEntryName(entryId, newNickname, this.storage);
  }

  resetRound(): void {
    this.voiceRouter.resetAll();
    this.engine.resetRound(undefined, this.livePhoneIds);
    this.savedEntryIdByActor.clear();
    this.roundSaved = false;
    this.syncMultiPhoneAntiCrosstalk();
  }

  resetForNewRoom(): void {
    this.livePhoneIds.clear();
    this.voiceRouter.resetAll();
    this.engine.resetRound(undefined, this.livePhoneIds);
    this.savedEntryIdByActor.clear();
    this.roundSaved = false;
    this.syncMultiPhoneAntiCrosstalk();
  }

  step(dt: number, localMicDb: number): ParkourEngineEvent[] {
    if (!this.started) {
      return [];
    }
    this.voiceRouter.feedDb('LOCAL', localMicDb);

    // Gate out voice charging whenever a runner is airborne, settling, rescuing, dead, or gameover
    const preSnap = this.engine.getSnapshot();
    for (const r of preSnap.runners) {
      const canCharge =
        preSnap.phase === 'playing' &&
        r.alive &&
        (r.state === 'idle' || r.state === 'charging');
      if (!canCharge) {
        this.voiceRouter.suppressUntilSilence(r.actorId);
      }
    }

    const voiceEvents = this.voiceRouter.step(dt);

    // Sync live charge state onto each eligible runner before stepping engine
    for (const r of this.engine.getSnapshot().runners) {
      if (r.alive && (r.state === 'idle' || r.state === 'charging')) {
        const ch = this.voiceRouter.getChannelState(r.actorId);
        this.engine.setRunnerChargeVisual(r.actorId, ch.isCharging, ch.chargeSec);
      }
    }

    for (const ev of voiceEvents) {
      if (ev.type === 'release') {
        this.engine.triggerJump(ev.actorId, ev.chargeSec);
      } else if (ev.type === 'overcharge') {
        this.engine.triggerOvercharge(ev.actorId);
      }
    }

    this.engine.step(dt);
    const events = this.engine.consumeEvents();

    // Immediately auto-save all round runners to localStorage the instant gameover occurs!
    if (!this.roundSaved && this.engine.getSnapshot().phase === 'gameover') {
      this.roundSaved = true;
      this.voiceRouter.setManualHold('LOCAL', false);
      const runners = this.engine.getSnapshot().runners;
      const created = recordRoundEntries(
        runners.map((r) => ({
          nickname: r.nickname,
          animal: r.animal,
          distanceM: r.distanceM,
          blocksCleared: r.blocksCleared,
          maxStreak: r.maxStreak,
          epitaph: r.deathEpitaph ?? DEATH_EPITAPHS['midair-coyote'],
          sourceLabel: r.isLocal ? '车机本机' : '手机麦',
        })),
        this.storage,
      );
      this.savedEntryIdByActor.clear();
      runners.forEach((r, idx) => {
        const entry = created[idx];
        if (entry) {
          this.savedEntryIdByActor.set(r.actorId, entry.id);
        }
      });
    }

    return events;
  }

  getSnapshot(): ParkourFrameSnapshot {
    return this.engine.getSnapshot();
  }

  buildRoomStatePayload(
    connectedPhonesOverride?: number,
  ): Omit<CarRoomStatePacket, 't'> {
    const snap = this.engine.getSnapshot();
    return {
      activeGame: 'voice-jump',
      phase: snap.phase,
      connectedPhones: Math.max(
        this.livePhoneIds.size,
        connectedPhonesOverride ?? 0,
      ),
      multiPhoneAntiCrosstalk: this.isMultiPhoneAntiCrosstalk(),
      restartCooldownSec: Math.round(snap.restartCooldownSec * 10) / 10,
      leaderDistanceM: snap.leaderDistanceM,
      players: this.engine.getRankedStandings(),
    };
  }
}
