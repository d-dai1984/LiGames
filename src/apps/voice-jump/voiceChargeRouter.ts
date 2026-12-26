import {
  MAX_OVERCHARGE_SEC,
  MIN_VALID_CHARGE_SEC,
  MULTI_HOLD_DB,
  MULTI_TRIGGER_DB,
  SOLO_HOLD_DB,
  SOLO_TRIGGER_DB,
  VOICE_DEBOUNCE_SEC,
} from './types';

export type VoiceChargeEventType = 'release' | 'overcharge';

export interface VoiceChargeEvent {
  type: VoiceChargeEventType;
  actorId: string;
  chargeSec: number;
}

export interface VoiceChannelSnapshot {
  actorId: string;
  db: number;
  isCharging: boolean;
  chargeSec: number;
  isManualHold: boolean;
}

interface VoiceChannelInternal {
  actorId: string;
  db: number;
  manualHold: boolean;
  wasManualCharge: boolean;
  isCharging: boolean;
  chargeSec: number;
  silenceSec: number;
  lockedUntilSilence: boolean;
  staleSec: number;
}

const EMPTY_CHANNEL_SNAPSHOT: VoiceChannelSnapshot = {
  actorId: '',
  db: 30,
  isCharging: false,
  chargeSec: 0,
  isManualHold: false,
};

/**
 * Per-player voice-duration charge state machine with:
 * - Solo (56/51 dB) vs multi-phone near-mouth anti-crosstalk (68/62 dB) hysteresis
 * - 140ms micro-gap debounce bridging brief breath wobbles & excluding trailing silence
 * - 80ms transient noise filter
 * - 2.20s overcharge explosion cap + lockout until voice stops
 * - Snappy 0ms-release manual hold override for car screen touch / Spacebar
 */
export class MultiPlayerVoiceRouter {
  private readonly channels = new Map<string, VoiceChannelInternal>();
  private readonly eventScratch: VoiceChargeEvent[] = [];
  private multiPhoneMode = false;
  private noiseFloorDb = 38;

  setMultiPhoneMode(enabled: boolean): void {
    this.multiPhoneMode = enabled;
  }

  isMultiPhoneMode(): boolean {
    return this.multiPhoneMode;
  }

  setNoiseFloorDb(db: number): void {
    if (Number.isFinite(db)) {
      this.noiseFloorDb = Math.max(30, Math.min(62, db));
    }
  }

  getThresholds(): { triggerDb: number; holdDb: number } {
    if (this.multiPhoneMode) {
      const triggerDb = Math.max(MULTI_TRIGGER_DB, this.noiseFloorDb + 12);
      return {
        triggerDb,
        holdDb: Math.max(MULTI_HOLD_DB, triggerDb - 6),
      };
    }
    const triggerDb = Math.max(SOLO_TRIGGER_DB, this.noiseFloorDb + 12);
    return {
      triggerDb,
      holdDb: Math.max(SOLO_HOLD_DB, triggerDb - 5),
    };
  }

  feedDb(actorId: string, db: number): void {
    const ch = this.ensureChannel(actorId);
    ch.db = Number.isFinite(db) ? Math.max(30, Math.min(110, db)) : 30;
    ch.staleSec = 0;
  }

  setManualHold(actorId: string, holding: boolean): void {
    const ch = this.ensureChannel(actorId);
    ch.manualHold = holding;
    if (holding) {
      ch.staleSec = 0;
    }
  }

  resetChannel(actorId: string): void {
    const ch = this.channels.get(actorId);
    if (!ch) return;
    ch.isCharging = false;
    ch.chargeSec = 0;
    ch.silenceSec = 0;
    ch.wasManualCharge = false;
    ch.lockedUntilSilence = false;
  }

  /**
   * Cancels any active charge and locks the channel until voice/manual-hold drops below holdDb.
   * Prevents mid-flight cheering or sustained holding from leaking into the next block jump.
   */
  suppressUntilSilence(actorId: string): void {
    const ch = this.channels.get(actorId);
    if (!ch) return;
    const { holdDb } = this.getThresholds();
    ch.isCharging = false;
    ch.chargeSec = 0;
    ch.silenceSec = 0;
    ch.wasManualCharge = false;
    if (ch.manualHold || ch.db >= holdDb) {
      ch.lockedUntilSilence = true;
    }
  }

  resetAll(): void {
    for (const ch of this.channels.values()) {
      ch.isCharging = false;
      ch.chargeSec = 0;
      ch.silenceSec = 0;
      ch.wasManualCharge = false;
      ch.lockedUntilSilence = false;
      ch.manualHold = false;
      ch.db = 30;
    }
  }

  removeChannel(actorId: string): void {
    this.channels.delete(actorId);
  }

  getChannelState(actorId: string): VoiceChannelSnapshot {
    const ch = this.channels.get(actorId);
    if (!ch) {
      return { ...EMPTY_CHANNEL_SNAPSHOT, actorId };
    }
    return {
      actorId: ch.actorId,
      db: ch.db,
      isCharging: ch.isCharging,
      chargeSec: ch.chargeSec,
      isManualHold: ch.manualHold,
    };
  }

  step(rawDt: number): VoiceChargeEvent[] {
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(0.05, rawDt) : 0;
    this.eventScratch.length = 0;
    if (dt === 0) return this.eventScratch;

    const { triggerDb, holdDb } = this.getThresholds();

    for (const ch of this.channels.values()) {
      // If a remote phone stops sending frames for > 0.65s, decay its dB to silent
      if (!ch.manualHold) {
        ch.staleSec += dt;
        if (ch.staleSec > 0.65) {
          ch.db = 30;
        }
      }

      const activeInput = ch.isCharging
        ? ch.manualHold || ch.db >= holdDb
        : ch.manualHold || ch.db >= triggerDb;

      if (ch.lockedUntilSilence) {
        if (!ch.manualHold && ch.db < holdDb) {
          ch.lockedUntilSilence = false;
        }
        continue;
      }

      if (activeInput) {
        if (!ch.isCharging) {
          ch.isCharging = true;
          ch.chargeSec = dt;
          ch.silenceSec = 0;
          ch.wasManualCharge = ch.manualHold;
        } else {
          if (ch.silenceSec > 0) {
            // Bridge brief micro-gap inside the 140ms grace window
            ch.chargeSec += ch.silenceSec + dt;
            ch.silenceSec = 0;
          } else {
            ch.chargeSec += dt;
          }
          if (ch.manualHold) {
            ch.wasManualCharge = true;
          }
        }

        if (ch.chargeSec >= MAX_OVERCHARGE_SEC) {
          this.eventScratch.push({
            type: 'overcharge',
            actorId: ch.actorId,
            chargeSec: MAX_OVERCHARGE_SEC,
          });
          ch.isCharging = false;
          ch.chargeSec = 0;
          ch.silenceSec = 0;
          ch.wasManualCharge = false;
          ch.lockedUntilSilence = true;
        }
      } else if (ch.isCharging) {
        // Manual hold releases immediately with 0ms lag; microphone voice uses 140ms debounce
        const shouldCommit = ch.wasManualCharge
          ? true
          : (ch.silenceSec += dt) >= VOICE_DEBOUNCE_SEC;

        if (shouldCommit) {
          const committedCharge = ch.chargeSec;
          ch.isCharging = false;
          ch.chargeSec = 0;
          ch.silenceSec = 0;
          ch.wasManualCharge = false;

          if (committedCharge >= MIN_VALID_CHARGE_SEC) {
            this.eventScratch.push({
              type: 'release',
              actorId: ch.actorId,
              chargeSec: Math.min(MAX_OVERCHARGE_SEC, committedCharge),
            });
          }
        }
      }
    }

    return this.eventScratch;
  }

  private ensureChannel(actorId: string): VoiceChannelInternal {
    let ch = this.channels.get(actorId);
    if (!ch) {
      ch = {
        actorId,
        db: 30,
        manualHold: false,
        wasManualCharge: false,
        isCharging: false,
        chargeSec: 0,
        silenceSec: 0,
        lockedUntilSilence: false,
        staleSec: 0,
      };
      this.channels.set(actorId, ch);
    }
    return ch;
  }
}
