import {
  ANIMAL_VOCAL_PROFILES,
  type AnimalId,
  type EscalationLevel,
  type ExpressionTier,
  type ZooSpringFrame,
} from './types';

export interface ZooSpringStepInput {
  db: number;
  touchBoost?: number;
  dt: number;
}

const MIN_DB = 30;
const MAX_DB = 110;
const MAX_DT = 0.05;
const SUBSTEP_DT = 1 / 120;

const MIN_STRETCH = -0.18;
const MAX_STRETCH = 1.55;

const TAUNT_MIN_DB = 44;
const TAUNT_LINGER_SEC = 1.3;
const TAUNT_MANUAL_LINGER_SEC = 1.6;
const TAUNT_PHRASE_ROTATE_SEC = 2.2;

const TOUCH_WAKE_THRESHOLD = 0.15;
const BURST_TOUCH_THRESHOLD = 0.78;
const BURST_DURATION_SEC = 3.2;
const BURST_TARGET_STRETCH = 1.28;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function mapTouchToTargetStretch(touchBoost: number): number {
  if (touchBoost < TOUCH_WAKE_THRESHOLD) {
    return 0;
  }
  const tNorm = clamp(
    (touchBoost - TOUCH_WAKE_THRESHOLD) / (1 - TOUCH_WAKE_THRESHOLD),
    0,
    1,
  );
  return 0.08 + Math.pow(tNorm, 0.95) * 1.04;
}

export function createInitialZooSpringFrame(): ZooSpringFrame {
  return {
    db: MIN_DB,
    peakDb: MIN_DB,
    stretch: 0,
    velocity: 0,
    jitter: 0,
    burstCharge: 0,
    isBursting: false,
    burstRemainingSec: 0,
    tier: 'calm',
    touchBoost: 0,
    tauntIntensity: 0,
    escalationLevel: 0,
    tauntBubbleText: null,
  };
}

export class ZooSpringEngine {
  private animalId: AnimalId;
  private db = MIN_DB;
  private peakDb = MIN_DB;
  private stretch = 0;
  private velocity = 0;
  private jitter = 0;
  private burstCharge = 0;
  private isBursting = false;
  private burstRemainingSec = 0;
  private tier: ExpressionTier = 'calm';
  private touchBoost = 0;
  private tauntIntensity = 0;
  private escalationLevel: EscalationLevel = 0;
  private tauntBubbleText: string | null = null;
  private tauntLingerSec = 0;
  private tauntHoldSec = 0;
  private tauntPhraseIndex = 0;

  constructor(animalId: AnimalId = 'marmot') {
    this.animalId = animalId;
  }

  setAnimal(animalId: AnimalId): void {
    if (this.animalId === animalId) {
      return;
    }
    this.animalId = animalId;
    if (this.tauntBubbleText !== null) {
      const phrases = ANIMAL_VOCAL_PROFILES[animalId].tauntPhrases;
      this.tauntBubbleText =
        phrases[this.tauntPhraseIndex % phrases.length] ?? null;
    }
  }

  getAnimal(): AnimalId {
    return this.animalId;
  }

  step(input: ZooSpringStepInput): ZooSpringFrame {
    const dt = Number.isFinite(input.dt) ? clamp(input.dt, 0, MAX_DT) : 0;
    const db = Number.isFinite(input.db) ? clamp(input.db, MIN_DB, MAX_DB) : MIN_DB;
    const touchBoost = Number.isFinite(input.touchBoost ?? 0)
      ? clamp(input.touchBoost ?? 0, 0, 1)
      : 0;

    const profile = ANIMAL_VOCAL_PROFILES[this.animalId];

    this.db = db;
    this.touchBoost = touchBoost;
    if (db > this.peakDb) {
      this.peakDb = db;
    }

    const isVocalAwake = db >= profile.wakeDb;
    const isTouchAwake = touchBoost >= TOUCH_WAKE_THRESHOLD;
    const isWeakVoiceTaunt =
      !this.isBursting &&
      !isTouchAwake &&
      db >= TAUNT_MIN_DB &&
      db < profile.wakeDb;

    let targetStretch = 0;

    if (this.isBursting || isVocalAwake || isTouchAwake) {
      // Progressive escalation / burst mode: exit taunt immediately
      this.tauntLingerSec = 0;
      this.tauntHoldSec = 0;
      this.tauntBubbleText = null;
      this.tauntIntensity =
        dt > 0 ? Math.max(0, this.tauntIntensity - dt * 14) : 0;
      if (this.tauntIntensity < 0.01) {
        this.tauntIntensity = 0;
      }

      // Burst charge / active burst countdown
      if (this.isBursting) {
        this.burstRemainingSec = Math.max(0, this.burstRemainingSec - dt);
        if (this.burstRemainingSec <= 0) {
          this.isBursting = false;
          this.burstRemainingSec = 0;
          this.burstCharge = 0;
        } else {
          this.burstCharge = 1;
        }
      } else if (db >= profile.burstDb || touchBoost >= BURST_TOUCH_THRESHOLD) {
        const dbDrive =
          db >= profile.burstDb
            ? clamp(
                (db - profile.burstDb) / Math.max(10, 108 - profile.burstDb),
                0,
                1,
              )
            : 0;
        const touchDrive =
          touchBoost >= BURST_TOUCH_THRESHOLD
            ? clamp(
                (touchBoost - BURST_TOUCH_THRESHOLD) /
                  (1 - BURST_TOUCH_THRESHOLD),
                0,
                1,
              )
            : 0;
        const chargeRate = 0.45 + Math.max(dbDrive, touchDrive) * 0.55;
        this.burstCharge = Math.min(1, this.burstCharge + chargeRate * dt);
        if (this.burstCharge >= 1) {
          this.isBursting = true;
          this.burstRemainingSec = BURST_DURATION_SEC;
          this.burstCharge = 1;
          this.velocity = Math.max(this.velocity, 3.2);
        }
      } else {
        // Below burst threshold: burstCharge never builds, gently decays
        this.burstCharge = Math.max(0, this.burstCharge - 0.08 * dt);
      }

      // Differentiated nonlinear progressive target stretch
      let dbTarget = 0;
      if (isVocalAwake) {
        const normalized = clamp(
          (db - profile.wakeDb) / Math.max(1, 104 - profile.wakeDb),
          0,
          1,
        );
        dbTarget = 0.08 + Math.pow(normalized, profile.exponent) * 1.08;
      }
      const touchTarget = mapTouchToTargetStretch(touchBoost);
      targetStretch = Math.max(dbTarget, touchTarget);
      if (this.isBursting) {
        targetStretch = Math.max(targetStretch, BURST_TARGET_STRETCH);
      }

      // Resolve 4-stage progressive escalation level and expression tier
      if (this.isBursting) {
        this.escalationLevel = 4;
        this.tier = 'burst';
      } else if (targetStretch >= 0.62) {
        this.escalationLevel = 3;
        this.tier = 'shout';
      } else if (targetStretch >= 0.25) {
        this.escalationLevel = 2;
        this.tier = 'shout';
      } else {
        this.escalationLevel = 1;
        this.tier = 'talk';
      }
    } else if (isWeakVoiceTaunt || this.tauntLingerSec > 0) {
      // Weak-voice smug taunt mode: ZERO stretch, ZERO burst charging
      targetStretch = 0;
      this.burstCharge = Math.max(0, this.burstCharge - 0.16 * dt);
      this.escalationLevel = 0;

      if (isWeakVoiceTaunt) {
        const wasIdle = this.tauntLingerSec <= 0 || this.tauntBubbleText === null;
        this.tauntLingerSec = TAUNT_LINGER_SEC;
        this.tauntHoldSec += dt;

        if (wasIdle || this.tauntHoldSec >= TAUNT_PHRASE_ROTATE_SEC) {
          this.tauntHoldSec = 0;
          const phrases = profile.tauntPhrases;
          this.tauntBubbleText =
            phrases[this.tauntPhraseIndex % phrases.length] ?? null;
          this.tauntPhraseIndex += 1;
        }

        const weakNorm = clamp(
          (db - TAUNT_MIN_DB) / Math.max(1, profile.wakeDb - TAUNT_MIN_DB),
          0,
          1,
        );
        const goalTaunt = 0.78 + weakNorm * 0.22;
        const rampBlend = dt > 0 ? Math.min(1, dt * 10) : 1;
        this.tauntIntensity = clamp(
          this.tauntIntensity + (goalTaunt - this.tauntIntensity) * rampBlend,
          0,
          1,
        );
        this.tier = 'taunt';
      } else {
        // Smug 1.3s linger countdown after weak voice stops
        this.tauntLingerSec = Math.max(0, this.tauntLingerSec - dt);
        this.tauntHoldSec = 0;
        if (this.tauntLingerSec > 0) {
          const fadeWindow = 0.25;
          const lingerGoal =
            this.tauntLingerSec < fadeWindow
              ? 0.85 * (this.tauntLingerSec / fadeWindow)
              : 0.88;
          const blend = dt > 0 ? Math.min(1, dt * 12) : 1;
          this.tauntIntensity = clamp(
            this.tauntIntensity + (lingerGoal - this.tauntIntensity) * blend,
            0,
            1,
          );
          this.tier = 'taunt';
        } else {
          this.tauntBubbleText = null;
          this.tauntIntensity = Math.max(0, this.tauntIntensity - dt * 10);
          this.tier = 'calm';
        }
      }
    } else {
      // Calm silence
      targetStretch = 0;
      this.burstCharge = Math.max(0, this.burstCharge - 0.18 * dt);
      this.tauntBubbleText = null;
      this.tauntHoldSec = 0;
      this.tauntIntensity = Math.max(0, this.tauntIntensity - dt * 8);
      if (this.tauntIntensity < 0.01) {
        this.tauntIntensity = 0;
      }
      this.escalationLevel = 0;
      this.tier = 'calm';
    }

    // Integrate underdamped 2nd-order spring-damper with animal-specific stiffness & damping
    if (dt > 0) {
      const substeps = Math.max(1, Math.ceil(dt / SUBSTEP_DT));
      const h = dt / substeps;
      for (let i = 0; i < substeps; i += 1) {
        const accel =
          profile.stiffness * (targetStretch - this.stretch) -
          profile.damping * this.velocity;
        this.velocity += accel * h;
        this.stretch += this.velocity * h;

        if (this.stretch < MIN_STRETCH) {
          this.stretch = MIN_STRETCH;
          if (this.velocity < 0) {
            this.velocity *= -0.25;
          }
        } else if (this.stretch > MAX_STRETCH) {
          this.stretch = MAX_STRETCH;
          if (this.velocity > 0) {
            this.velocity *= -0.25;
          }
        }
      }
    }

    // Compute high-frequency jitter intensity in [0, 1] aligned with escalation level
    let targetJitter = 0;
    if (this.escalationLevel === 4) {
      targetJitter = 0.96;
    } else if (this.escalationLevel === 3) {
      targetJitter = clamp(0.6 + (targetStretch - 0.62) * 0.55, 0.58, 0.88);
    } else if (this.escalationLevel === 2) {
      targetJitter = clamp(0.24 + (targetStretch - 0.25) * 0.78, 0.22, 0.55);
    } else if (this.escalationLevel === 1) {
      targetJitter = clamp(0.08 + (targetStretch - 0.08) * 0.75, 0.06, 0.22);
    } else if (Math.abs(this.velocity) > 0.4) {
      targetJitter = clamp(Math.abs(this.velocity) / 14, 0, 0.2);
    }

    const jitterBlend = dt > 0 ? Math.min(1, dt * 18) : 1;
    this.jitter = clamp(
      this.jitter + (targetJitter - this.jitter) * jitterBlend,
      0,
      1,
    );

    return this.getFrame();
  }

  triggerManualBurst(): void {
    this.tauntLingerSec = 0;
    this.tauntHoldSec = 0;
    this.tauntIntensity = 0;
    this.tauntBubbleText = null;
    this.isBursting = true;
    this.burstRemainingSec = BURST_DURATION_SEC;
    this.burstCharge = 1;
    this.velocity = Math.max(this.velocity, 3.5);
    this.jitter = Math.max(this.jitter, 0.92);
    this.escalationLevel = 4;
    this.tier = 'burst';
  }

  triggerManualTaunt(): void {
    if (this.isBursting) {
      return;
    }
    const phrases = ANIMAL_VOCAL_PROFILES[this.animalId].tauntPhrases;
    this.tauntLingerSec = TAUNT_MANUAL_LINGER_SEC;
    this.tauntHoldSec = 0;
    this.tauntIntensity = 1.0;
    this.escalationLevel = 0;
    this.tier = 'taunt';
    this.tauntBubbleText =
      phrases[this.tauntPhraseIndex % phrases.length] ?? null;
    this.tauntPhraseIndex += 1;
  }

  resetPeak(): void {
    this.peakDb = this.db;
  }

  reset(): void {
    this.db = MIN_DB;
    this.peakDb = MIN_DB;
    this.stretch = 0;
    this.velocity = 0;
    this.jitter = 0;
    this.burstCharge = 0;
    this.isBursting = false;
    this.burstRemainingSec = 0;
    this.tier = 'calm';
    this.touchBoost = 0;
    this.tauntIntensity = 0;
    this.escalationLevel = 0;
    this.tauntBubbleText = null;
    this.tauntLingerSec = 0;
    this.tauntHoldSec = 0;
  }

  private getFrame(): ZooSpringFrame {
    return {
      db: this.db,
      peakDb: this.peakDb,
      stretch: this.stretch,
      velocity: this.velocity,
      jitter: this.jitter,
      burstCharge: this.burstCharge,
      isBursting: this.isBursting,
      burstRemainingSec: this.burstRemainingSec,
      tier: this.tier,
      touchBoost: this.touchBoost,
      tauntIntensity: this.tauntIntensity,
      escalationLevel: this.escalationLevel,
      tauntBubbleText: this.tauntBubbleText,
    };
  }
}
