import type { ExpressionTier, ZooSpringFrame } from './types';

export interface ZooSpringStepInput {
  db: number;
  touchBoost?: number;
  dt: number;
}

const MIN_DB = 30;
const MAX_DB = 110;
const MAX_DT = 0.05;
const SUBSTEP_DT = 1 / 120;

const SPRING_STIFFNESS = 140;
const SPRING_DAMPING = 7.0;
const MIN_STRETCH = -0.18;
const MAX_STRETCH = 1.55;

const BURST_DB_THRESHOLD = 72;
const BURST_TOUCH_THRESHOLD = 0.75;
const BURST_DURATION_SEC = 3.2;
const BURST_TARGET_STRETCH = 1.25;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function mapDbToTargetStretch(db: number): number {
  if (db <= 40) {
    return 0;
  }
  if (db < 50) {
    const t = (db - 40) / 10;
    return 0.25 * Math.pow(t, 2.4);
  }
  if (db < 68) {
    const t = (db - 50) / 18;
    return 0.25 + 0.3 * Math.pow(t, 0.95);
  }
  if (db < 70) {
    const t = (db - 68) / 2;
    return 0.55 + 0.05 * t;
  }
  if (db < 88) {
    const t = (db - 70) / 18;
    return 0.6 + 0.4 * Math.pow(t, 0.88);
  }
  const t = (db - 88) / (MAX_DB - 88);
  return 1.0 + 0.25 * Math.pow(t, 0.8);
}

function mapTouchToTargetStretch(touchBoost: number): number {
  if (touchBoost <= 0) {
    return 0;
  }
  return 1.05 * Math.pow(touchBoost, 0.82);
}

function resolveExpressionTier(
  db: number,
  stretch: number,
  touchBoost: number,
  isBursting: boolean,
): ExpressionTier {
  if (isBursting || db >= 88 || stretch >= 1.05) {
    return 'burst';
  }
  if (db >= 70 || touchBoost >= 0.65 || stretch >= 0.6) {
    return 'shout';
  }
  if (db >= 50 || touchBoost >= 0.25 || stretch >= 0.22) {
    return 'talk';
  }
  return 'calm';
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
  };
}

export class ZooSpringEngine {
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

  step(input: ZooSpringStepInput): ZooSpringFrame {
    const dt = Number.isFinite(input.dt) ? clamp(input.dt, 0, MAX_DT) : 0;
    const db = Number.isFinite(input.db) ? clamp(input.db, MIN_DB, MAX_DB) : MIN_DB;
    const touchBoost = Number.isFinite(input.touchBoost ?? 0)
      ? clamp(input.touchBoost ?? 0, 0, 1)
      : 0;

    this.db = db;
    this.touchBoost = touchBoost;
    if (db > this.peakDb) {
      this.peakDb = db;
    }

    // Update burst charge / active burst countdown
    if (this.isBursting) {
      this.burstRemainingSec = Math.max(0, this.burstRemainingSec - dt);
      if (this.burstRemainingSec <= 0) {
        this.isBursting = false;
        this.burstRemainingSec = 0;
        this.burstCharge = 0;
      } else {
        this.burstCharge = 1;
      }
    } else if (db >= BURST_DB_THRESHOLD || touchBoost >= BURST_TOUCH_THRESHOLD) {
      const dbDrive =
        db >= BURST_DB_THRESHOLD
          ? clamp((db - BURST_DB_THRESHOLD) / 28, 0, 1)
          : 0;
      const touchDrive =
        touchBoost >= BURST_TOUCH_THRESHOLD
          ? clamp((touchBoost - BURST_TOUCH_THRESHOLD) / (1 - BURST_TOUCH_THRESHOLD), 0, 1)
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
      const isCalm = db < 55 && touchBoost < 0.25;
      const decayRate = isCalm ? 0.18 : 0.07;
      this.burstCharge = Math.max(0, this.burstCharge - decayRate * dt);
    }

    // Compute nonlinear target stretch
    const dbTarget = mapDbToTargetStretch(db);
    const touchTarget = mapTouchToTargetStretch(touchBoost);
    let targetStretch = Math.max(dbTarget, touchTarget);
    if (this.isBursting) {
      targetStretch = Math.max(targetStretch, BURST_TARGET_STRETCH);
    }

    // Integrate underdamped 2nd-order spring-damper with substepping for 60Hz/90Hz consistency
    if (dt > 0) {
      const substeps = Math.max(1, Math.ceil(dt / SUBSTEP_DT));
      const h = dt / substeps;
      for (let i = 0; i < substeps; i += 1) {
        const accel =
          SPRING_STIFFNESS * (targetStretch - this.stretch) -
          SPRING_DAMPING * this.velocity;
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

    // Compute high-frequency jitter intensity in [0, 1]
    const dbJitter = clamp((db - 48) / 48, 0, 1);
    const stretchJitter = clamp((this.stretch - 0.18) / 1.05, 0, 1);
    const velocityJitter = clamp(Math.abs(this.velocity) / 9, 0, 0.35);
    const touchJitter = clamp((touchBoost - 0.2) / 0.8, 0, 0.85);
    let targetJitter = clamp(
      Math.max(dbJitter, stretchJitter * 0.9, touchJitter) + velocityJitter * 0.3,
      0,
      1,
    );
    if (this.isBursting) {
      targetJitter = Math.max(targetJitter, 0.92);
    }
    const jitterBlend = dt > 0 ? Math.min(1, dt * 18) : 1;
    this.jitter = clamp(
      this.jitter + (targetJitter - this.jitter) * jitterBlend,
      0,
      1,
    );

    this.tier = resolveExpressionTier(
      this.db,
      this.stretch,
      this.touchBoost,
      this.isBursting,
    );

    return this.getFrame();
  }

  triggerManualBurst(): void {
    this.isBursting = true;
    this.burstRemainingSec = BURST_DURATION_SEC;
    this.burstCharge = 1;
    this.velocity = Math.max(this.velocity, 3.5);
    this.jitter = Math.max(this.jitter, 0.92);
    this.tier = 'burst';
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
    };
  }
}
