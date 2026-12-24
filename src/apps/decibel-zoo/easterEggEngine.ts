import {
  EASTER_EGG_CATALOG,
  type AnimalEasterEggFrame,
  type EasterEggId,
} from './types';

export interface SlotPointerInput {
  pointerId: number;
  localX: number;
  localY: number;
  totalStagePointers?: number;
  nowMs?: number;
}

export interface EasterEggControllerOptions {
  onDiscover?: (id: EasterEggId) => void;
}

interface SwirlSample {
  timeMs: number;
  dTheta: number;
}

interface ZigZagReversal {
  timeMs: number;
  axis: 'x' | 'y';
  dir: -1 | 1;
}

interface TrackedPointer {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  downAtMs: number;
  lastMoveAtMs: number;
  totalTravel: number;
  noseHoldMs: number;
  noseStillInside: boolean;
  patDurationMs: number;
  patPathX: number;
  swirlLastAngle: number | null;
  swirlSamples: SwirlSample[];
  zigAnchorX: number;
  zigAnchorY: number;
  lastZigDirX: -1 | 0 | 1;
  lastZigDirY: -1 | 0 | 1;
  zigHistory: ZigZagReversal[];
  isBoopCharging: boolean;
  consumedByEgg: boolean;
}

const MAX_DT = 0.05;
const SUBSTEP_DT = 1 / 120;

const DISCO_DURATION = 3.2;
const TICKLE_DURATION = 2.8;
const DIZZY_DURATION = 3.0;
const SNEEZE_WINDUP_DURATION = 0.65;
const SNEEZE_ACTIVE_DURATION = 1.4;
const BOOP_ACTIVE_DURATION = 1.1;
const SLEEP_DURATION = 6.0;
const PINCH_SNAPBACK_DURATION = 0.65;
const STARTLE_DURATION = 0.65;

const DODGE_QUIPS = [
  '略略略 戳不到~',
  '咻! 闪现!',
  '太慢啦~',
  '抓不到我!',
] as const;

const EGG_COMIC_TEXT = new Map<EasterEggId, string>(
  EASTER_EGG_CATALOG.map((item) => [item.id, item.comicText]),
);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getNowMs(explicit?: number): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    return explicit;
  }
  return Date.now();
}

export function createEmptyEasterEggFrame(): AnimalEasterEggFrame {
  return {
    activeEgg: null,
    eggProgress: 0,
    eggPhase: 'idle',
    dodgeX: 0,
    dodgeY: 0,
    dodgeTilt: 0,
    squashX: 1,
    squashY: 1,
    comicBubbleText: null,
  };
}

export class EasterEggController {
  private readonly onDiscover?: (id: EasterEggId) => void;
  private readonly pointers = new Map<number, TrackedPointer>();

  private activeEgg: EasterEggId | null = null;
  private eggPhase: 'idle' | 'windup' | 'active' = 'idle';
  private eggElapsed = 0;
  private eggDuration = 0;
  private comicBubbleText: string | null = null;

  private dodgeX = 0;
  private dodgeY = 0;
  private dodgeTilt = 0;
  private dodgeTargetX = 0;
  private dodgeTargetY = 0;
  private dodgeTargetTilt = 0;
  private lastDodgeDir: -1 | 1 = 1;
  private lastDodgeAtMs = -10_000;
  private dodgeCombo = 0;

  private squashX = 1;
  private squashY = 1;
  private squashTargetX = 1;
  private squashTargetY = 1;
  private squashVelX = 0;
  private squashVelY = 0;

  private pinchActive = false;
  private pinchBaseDx = 0.2;
  private pinchBaseDy = 0.2;

  private startleRemaining = 0;

  constructor(
    options?: EasterEggControllerOptions | ((id: EasterEggId) => void),
  ) {
    if (typeof options === 'function') {
      this.onDiscover = options;
    } else {
      this.onDiscover = options?.onDiscover;
    }
  }

  onPointerDown(input: SlotPointerInput): void {
    const nowMs = getNowMs(input.nowMs);
    const localX = clamp(input.localX, -1, 1);
    const localY = clamp(input.localY, -1, 1);
    const totalStagePointers = Math.max(
      input.totalStagePointers ?? this.pointers.size + 1,
      this.pointers.size + 1,
    );

    const pointer: TrackedPointer = {
      pointerId: input.pointerId,
      startX: localX,
      startY: localY,
      x: localX,
      y: localY,
      downAtMs: nowMs,
      lastMoveAtMs: nowMs,
      totalTravel: 0,
      noseHoldMs: 0,
      noseStillInside: Math.hypot(localX, localY - 0.02) < 0.24,
      patDurationMs: 0,
      patPathX: 0,
      swirlLastAngle: null,
      swirlSamples: [],
      zigAnchorX: localX,
      zigAnchorY: localY,
      lastZigDirX: 0,
      lastZigDirY: 0,
      zigHistory: [],
      isBoopCharging: false,
      consumedByEgg: false,
    };

    const rFromFace = Math.hypot(localX, localY - 0.05);
    if (rFromFace >= 0.08) {
      pointer.swirlLastAngle = Math.atan2(localY - 0.05, localX);
    }

    this.pointers.set(input.pointerId, pointer);

    // 1) Three-finger disco takes top priority across the whole stage
    if (totalStagePointers >= 3) {
      for (const p of this.pointers.values()) {
        p.consumedByEgg = true;
        p.isBoopCharging = false;
      }
      this.pinchActive = false;
      this.activateDisco();
      return;
    }

    // 2) Two active pointers on this animal slot -> pinch-squash
    if (this.pointers.size === 2) {
      this.enterPinchMode();
    }
  }

  onPointerMove(input: SlotPointerInput): void {
    const nowMs = getNowMs(input.nowMs);
    const localX = clamp(input.localX, -1, 1);
    const localY = clamp(input.localY, -1, 1);
    const totalStagePointers = Math.max(
      input.totalStagePointers ?? this.pointers.size,
      this.pointers.size,
    );

    if (totalStagePointers >= 3) {
      for (const p of this.pointers.values()) {
        p.consumedByEgg = true;
        p.isBoopCharging = false;
      }
      this.pinchActive = false;
      if (this.activeEgg !== 'three-finger-disco') {
        this.activateDisco();
      }
      return;
    }

    const p = this.pointers.get(input.pointerId);
    if (!p) {
      return;
    }

    const dx = localX - p.x;
    const dy = localY - p.y;
    const segDist = Math.hypot(dx, dy);
    const dtMs = Math.max(1, nowMs - p.lastMoveAtMs);

    p.x = localX;
    p.y = localY;
    p.totalTravel += segDist;
    p.lastMoveAtMs = nowMs;

    // 2-finger pinch-squash live update
    if (this.pointers.size === 2) {
      if (!this.pinchActive) {
        this.enterPinchMode();
      }
      this.updatePinchSquash();
      return;
    }

    if (this.pointers.size !== 1) {
      return;
    }

    // Update nose hold tracking for sneeze-blast
    const inNoseZone = Math.hypot(localX, localY - 0.02) < 0.24;
    if (inNoseZone && p.totalTravel < 0.35) {
      p.noseStillInside = true;
      p.noseHoldMs += Math.min(dtMs, 200);
      if (
        !p.consumedByEgg &&
        p.noseHoldMs >= 550 &&
        this.activeEgg !== 'sneeze-blast'
      ) {
        p.consumedByEgg = true;
        this.activateSneezeWindup();
        return;
      }
    } else {
      p.noseStillInside = false;
    }

    // 7) Boop-boing direct downward drag windup (guard against circular swirls)
    if (!p.consumedByEgg || p.isBoopCharging) {
      const deltaY = localY - p.startY;
      const deltaX = Math.abs(localX - p.startX);
      const isDirectDownwardPull =
        deltaY <= -0.26 &&
        deltaX < Math.abs(deltaY) * 0.85 &&
        p.totalTravel <= Math.abs(deltaY) * 1.45;
      if (isDirectDownwardPull) {
        p.isBoopCharging = true;
        p.consumedByEgg = true;
        this.activeEgg = 'boop-boing';
        this.eggPhase = 'windup';
        this.eggElapsed = 0;
        this.eggDuration = 0;
        this.squashTargetX = 1.45;
        this.squashTargetY = 0.48;
        this.squashX = 1.45;
        this.squashY = 0.48;
        this.squashVelX = 0;
        this.squashVelY = 0;
        this.comicBubbleText = '蓄力大饼…';
        return;
      }
    }

    if (p.consumedByEgg) {
      return;
    }

    // 4) Tickle-laugh zig-zag rub in lower body/armpit/chin area (localY <= 0.15)
    if (localY <= 0.15) {
      const strokeThreshold = 0.055;
      const anchorDx = localX - p.zigAnchorX;
      if (Math.abs(anchorDx) >= strokeThreshold) {
        const dir: -1 | 1 = anchorDx > 0 ? 1 : -1;
        if (p.lastZigDirX !== 0 && dir !== p.lastZigDirX) {
          p.zigHistory.push({ timeMs: nowMs, axis: 'x', dir });
        }
        p.lastZigDirX = dir;
        p.zigAnchorX = localX;
      }

      const anchorDy = localY - p.zigAnchorY;
      if (Math.abs(anchorDy) >= strokeThreshold) {
        const dir: -1 | 1 = anchorDy > 0 ? 1 : -1;
        if (p.lastZigDirY !== 0 && dir !== p.lastZigDirY) {
          p.zigHistory.push({ timeMs: nowMs, axis: 'y', dir });
        }
        p.lastZigDirY = dir;
        p.zigAnchorY = localY;
      }

      // Prune reversals outside 0.7s sliding window
      while (
        p.zigHistory.length > 0 &&
        nowMs - p.zigHistory[0].timeMs > 700
      ) {
        p.zigHistory.shift();
      }

      let xReversals = 0;
      let yReversals = 0;
      for (let i = 0; i < p.zigHistory.length; i += 1) {
        if (p.zigHistory[i].axis === 'x') {
          xReversals += 1;
        } else {
          yReversals += 1;
        }
      }

      if (xReversals >= 3 || yReversals >= 3) {
        p.consumedByEgg = true;
        this.activateTickleLaugh();
        return;
      }
    } else if (localY > 0.24) {
      // Leaving lower zone toward top of head (e.g. circling for dizzy-spin) clears tickle history
      p.zigHistory.length = 0;
      p.lastZigDirX = 0;
      p.lastZigDirY = 0;
    }

    // 5) Dizzy-spin circular swirl around face center (0, 0.05)
    const rFromFace = Math.hypot(localX, localY - 0.05);
    if (rFromFace >= 0.08) {
      const angle = Math.atan2(localY - 0.05, localX);
      if (p.swirlLastAngle !== null) {
        const dTheta = Math.atan2(
          Math.sin(angle - p.swirlLastAngle),
          Math.cos(angle - p.swirlLastAngle),
        );
        p.swirlSamples.push({ timeMs: nowMs, dTheta });
        while (
          p.swirlSamples.length > 0 &&
          nowMs - p.swirlSamples[0].timeMs > 2000
        ) {
          p.swirlSamples.shift();
        }
        let cumAngle = 0;
        for (let i = 0; i < p.swirlSamples.length; i += 1) {
          cumAngle += p.swirlSamples[i].dTheta;
        }
        if (Math.abs(cumAngle) >= 3.0 * Math.PI) {
          p.consumedByEgg = true;
          p.swirlSamples.length = 0;
          this.activateDizzySpin();
          return;
        }
      }
      p.swirlLastAngle = angle;
    }

    // 8) Pat-sleep-bubble slow gentle horizontal petting across top of head (localY > 0.22)
    if (localY > 0.22) {
      const dtSec = dtMs / 1000;
      const speed = segDist / Math.max(dtSec, 0.008);
      if (
        Math.abs(dx) >= 0.0015 &&
        Math.abs(dx) >= Math.abs(dy) * 1.05 &&
        speed <= 2.4
      ) {
        p.patDurationMs += Math.min(dtMs, 200);
        p.patPathX += Math.abs(dx);
        if (p.patDurationMs >= 750 && p.patPathX >= 0.22) {
          p.consumedByEgg = true;
          this.activatePatSleep();
          return;
        }
      } else if (speed > 3.2) {
        p.patDurationMs = Math.max(0, p.patDurationMs - dtMs * 1.5);
      }
    } else {
      p.patDurationMs = Math.max(0, p.patDurationMs - dtMs);
    }
  }

  onPointerUp(
    pointerIdOrInput: number | Pick<SlotPointerInput, 'pointerId' | 'nowMs'>,
    explicitNowMs?: number,
  ): void {
    const pointerId =
      typeof pointerIdOrInput === 'number'
        ? pointerIdOrInput
        : pointerIdOrInput.pointerId;
    const nowMs = getNowMs(
      typeof pointerIdOrInput === 'number'
        ? explicitNowMs
        : (pointerIdOrInput.nowMs ?? explicitNowMs),
    );

    const p = this.pointers.get(pointerId);
    if (!p) {
      return;
    }
    this.pointers.delete(pointerId);

    // Release from 2-finger pinch -> bouncy spring snap-back
    if (this.pinchActive && this.pointers.size < 2) {
      this.pinchActive = false;
      this.squashTargetX = 1;
      this.squashTargetY = 1;
      if (this.activeEgg === 'pinch-squash') {
        this.eggElapsed = 0;
        this.eggDuration = PINCH_SNAPBACK_DURATION;
      }
      return;
    }

    // Release from boop-boing pancake squish -> rocket launch!
    if (p.isBoopCharging) {
      this.activateBoopLaunch();
      return;
    }

    // 3) Quick face poke (< 240ms, travel < 0.14, on face) -> dodge-poke (or pop sleep bubble!)
    if (!p.consumedByEgg && this.pointers.size === 0) {
      const holdMs = nowMs - p.downAtMs;
      const isQuickFaceTap =
        holdMs < 240 &&
        p.totalTravel < 0.14 &&
        p.startY > -0.25 &&
        Math.abs(p.startX) < 0.55;

      if (isQuickFaceTap) {
        if (this.activeEgg === 'pat-sleep-bubble') {
          this.popSleepBubble();
          return;
        }
        this.activateDodgePoke(p.startX, nowMs);
      }
    }
  }

  onPointerCancel(
    pointerIdOrInput: number | Pick<SlotPointerInput, 'pointerId' | 'nowMs'>,
    explicitNowMs?: number,
  ): void {
    const pointerId =
      typeof pointerIdOrInput === 'number'
        ? pointerIdOrInput
        : pointerIdOrInput.pointerId;
    const p = this.pointers.get(pointerId);
    if (p) {
      p.consumedByEgg = true;
    }
    this.onPointerUp(pointerIdOrInput, explicitNowMs);
  }

  step(dt: number, currentDb = 30): AnimalEasterEggFrame {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0;

    // Advance stationary nose-hold timer even without pointermove events
    if (this.pointers.size === 1 && !this.pinchActive) {
      const onlyPointer = this.pointers.values().next().value;
      if (
        onlyPointer &&
        !onlyPointer.consumedByEgg &&
        onlyPointer.noseStillInside &&
        onlyPointer.totalTravel < 0.35
      ) {
        onlyPointer.noseHoldMs += safeDt * 1000;
        if (
          onlyPointer.noseHoldMs >= 550 &&
          this.activeEgg !== 'sneeze-blast'
        ) {
          onlyPointer.consumedByEgg = true;
          this.activateSneezeWindup();
        }
      }
    }

    // Pop sleeping snot bubble if loud sound interrupts sleep
    if (this.activeEgg === 'pat-sleep-bubble' && currentDb >= 68) {
      this.popSleepBubble();
    }

    // Advance active egg timeline
    if (this.activeEgg !== null) {
      const isHeldWindup =
        (this.activeEgg === 'boop-boing' && this.eggPhase === 'windup') ||
        (this.activeEgg === 'pinch-squash' && this.pinchActive);

      if (!isHeldWindup) {
        this.eggElapsed += safeDt;

        if (
          this.activeEgg === 'sneeze-blast' &&
          this.eggPhase === 'windup' &&
          this.eggElapsed >= SNEEZE_WINDUP_DURATION
        ) {
          this.eggPhase = 'active';
          this.eggElapsed = 0;
          this.eggDuration = SNEEZE_ACTIVE_DURATION;
          this.comicBubbleText = '阿嚏!!';
          this.squashTargetX = 1;
          this.squashTargetY = 1;
          this.squashVelX = -3.8;
          this.squashVelY = 4.2;
        } else if (
          this.eggDuration > 0 &&
          this.eggElapsed >= this.eggDuration
        ) {
          this.clearActiveEgg();
        }
      }
    }

    // Handle brief startled jump recovery after popping sleep bubble
    if (this.startleRemaining > 0) {
      this.startleRemaining = Math.max(0, this.startleRemaining - safeDt);
      if (this.startleRemaining === 0 && this.activeEgg === null) {
        this.comicBubbleText = null;
        this.dodgeTargetX = 0;
        this.dodgeTargetY = 0;
        this.dodgeTargetTilt = 0;
        this.squashTargetX = 1;
        this.squashTargetY = 1;
      }
    }

    // Smoothly animate dodge pose (snappy lunge out, elastic return at end)
    if (this.activeEgg === 'dodge-poke' && this.eggDuration > 0) {
      const p = clamp(this.eggElapsed / this.eggDuration, 0, 1);
      const env = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
      const goalX = this.dodgeTargetX * env;
      const goalY = this.dodgeTargetY * env;
      const goalTilt = this.dodgeTargetTilt * env;
      const blend = safeDt > 0 ? Math.min(1, safeDt * 22) : 1;
      this.dodgeX += (goalX - this.dodgeX) * blend;
      this.dodgeY += (goalY - this.dodgeY) * blend;
      this.dodgeTilt += (goalTilt - this.dodgeTilt) * blend;
    } else if (this.startleRemaining > 0) {
      const ratio = this.startleRemaining / STARTLE_DURATION;
      const hop = Math.sin(ratio * Math.PI * 0.5);
      this.dodgeX += (0 - this.dodgeX) * Math.min(1, safeDt * 14);
      this.dodgeY = 0.55 * hop;
      this.dodgeTilt = 0.28 * hop;
    } else {
      const relax = safeDt > 0 ? Math.min(1, safeDt * 14) : 1;
      this.dodgeX += (0 - this.dodgeX) * relax;
      this.dodgeY += (0 - this.dodgeY) * relax;
      this.dodgeTilt += (0 - this.dodgeTilt) * relax;
    }

    // Integrate stretchy mochi squash spring
    if (this.pinchActive || (this.activeEgg === 'boop-boing' && this.eggPhase === 'windup')) {
      const follow = safeDt > 0 ? Math.min(1, safeDt * 26) : 1;
      this.squashX += (this.squashTargetX - this.squashX) * follow;
      this.squashY += (this.squashTargetY - this.squashY) * follow;
      this.squashVelX = 0;
      this.squashVelY = 0;
    } else if (safeDt > 0) {
      const substeps = Math.max(1, Math.ceil(safeDt / SUBSTEP_DT));
      const h = safeDt / substeps;
      const k = 180;
      const c = 10.5;
      for (let i = 0; i < substeps; i += 1) {
        const ax = k * (this.squashTargetX - this.squashX) - c * this.squashVelX;
        const ay = k * (this.squashTargetY - this.squashY) - c * this.squashVelY;
        this.squashVelX += ax * h;
        this.squashVelY += ay * h;
        this.squashX = clamp(this.squashX + this.squashVelX * h, 0.42, 1.9);
        this.squashY = clamp(this.squashY + this.squashVelY * h, 0.42, 1.85);
      }
    }

    return this.getFrame();
  }

  triggerEgg(id: EasterEggId): AnimalEasterEggFrame {
    this.pinchActive = false;
    this.startleRemaining = 0;

    switch (id) {
      case 'dodge-poke':
        this.activateDodgePoke(0.15, Date.now());
        break;
      case 'tickle-laugh':
        this.activateTickleLaugh();
        break;
      case 'pinch-squash':
        this.activeEgg = 'pinch-squash';
        this.eggPhase = 'active';
        this.eggElapsed = 0;
        this.eggDuration = 1.6;
        this.squashX = 1.62;
        this.squashY = 0.72;
        this.squashTargetX = 1;
        this.squashTargetY = 1;
        this.squashVelX = 1.5;
        this.squashVelY = -1.2;
        this.comicBubbleText = EGG_COMIC_TEXT.get('pinch-squash') ?? null;
        this.notifyDiscover('pinch-squash');
        break;
      case 'dizzy-spin':
        this.activateDizzySpin();
        break;
      case 'sneeze-blast':
        this.activateSneezeWindup();
        break;
      case 'boop-boing':
        this.squashX = 1.45;
        this.squashY = 0.48;
        this.activateBoopLaunch();
        break;
      case 'three-finger-disco':
        this.activateDisco();
        break;
      case 'pat-sleep-bubble':
        this.activatePatSleep();
        break;
    }

    return this.getFrame();
  }

  getFrame(): AnimalEasterEggFrame {
    let eggProgress = 0;
    if (this.activeEgg !== null) {
      if (this.eggDuration > 0) {
        eggProgress = clamp(this.eggElapsed / this.eggDuration, 0, 1);
      } else if (this.eggPhase === 'windup' || this.pinchActive) {
        eggProgress = 0.5;
      }
    }

    return {
      activeEgg: this.activeEgg,
      eggProgress,
      eggPhase: this.eggPhase,
      dodgeX: this.dodgeX,
      dodgeY: this.dodgeY,
      dodgeTilt: this.dodgeTilt,
      squashX: this.squashX,
      squashY: this.squashY,
      comicBubbleText: this.comicBubbleText,
    };
  }

  getActivePointerCount(): number {
    return this.pointers.size;
  }

  isGestureSuppressingTouchBoost(): boolean {
    if (this.pinchActive || this.pointers.size >= 2) {
      return true;
    }
    if (
      this.activeEgg === 'boop-boing' ||
      this.activeEgg === 'tickle-laugh' ||
      this.activeEgg === 'dizzy-spin' ||
      this.activeEgg === 'three-finger-disco'
    ) {
      return true;
    }
    for (const p of this.pointers.values()) {
      if (p.isBoopCharging || p.consumedByEgg) {
        return true;
      }
    }
    return false;
  }

  reset(): void {
    this.pointers.clear();
    this.pinchActive = false;
    this.startleRemaining = 0;
    this.clearActiveEgg();
    this.dodgeX = 0;
    this.dodgeY = 0;
    this.dodgeTilt = 0;
    this.dodgeTargetX = 0;
    this.dodgeTargetY = 0;
    this.dodgeTargetTilt = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.squashVelX = 0;
    this.squashVelY = 0;
    this.dodgeCombo = 0;
  }

  private enterPinchMode(): void {
    const pair = Array.from(this.pointers.values());
    if (pair.length < 2) {
      return;
    }
    pair[0].consumedByEgg = true;
    pair[1].consumedByEgg = true;
    pair[0].isBoopCharging = false;
    pair[1].isBoopCharging = false;

    this.pinchActive = true;
    this.pinchBaseDx = Math.abs(pair[0].x - pair[1].x);
    this.pinchBaseDy = Math.abs(pair[0].y - pair[1].y);

    this.activeEgg = 'pinch-squash';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = 0;
    this.comicBubbleText = EGG_COMIC_TEXT.get('pinch-squash') ?? null;
    this.notifyDiscover('pinch-squash');
  }

  private updatePinchSquash(): void {
    const pair = Array.from(this.pointers.values());
    if (pair.length < 2) {
      return;
    }
    const absDx = Math.abs(pair[0].x - pair[1].x);
    const absDy = Math.abs(pair[0].y - pair[1].y);
    const dxDelta = absDx - this.pinchBaseDx;
    const dyDelta = absDy - this.pinchBaseDy;

    this.squashTargetX = clamp(1 + dxDelta * 1.55 - dyDelta * 0.4, 0.55, 1.85);
    this.squashTargetY = clamp(1 + dyDelta * 1.55 - dxDelta * 0.4, 0.55, 1.75);
    this.squashX = this.squashTargetX;
    this.squashY = this.squashTargetY;
  }

  private activateDodgePoke(tapX: number, nowMs: number): void {
    const isChain = nowMs - this.lastDodgeAtMs <= 1200;
    this.dodgeCombo = isChain ? Math.min(5, this.dodgeCombo + 1) : 0;
    this.lastDodgeAtMs = nowMs;

    let dir: -1 | 1;
    if (Math.abs(tapX) < 0.04) {
      dir = this.lastDodgeDir === 1 ? -1 : 1;
    } else {
      dir = tapX >= 0 ? -1 : 1;
    }
    this.lastDodgeDir = dir;

    const magX = 0.85 + Math.random() * 0.5; // [0.85, 1.35]
    const magY = -0.25 + Math.random() * 0.65; // [-0.25, +0.40]
    const tilt = -dir * 0.55; // ±0.55

    this.dodgeTargetX = dir * magX;
    this.dodgeTargetY = magY;
    this.dodgeTargetTilt = tilt;
    // Apply immediate snap kick so first frame shows agile dodge
    this.dodgeX = this.dodgeTargetX * 0.72;
    this.dodgeY = this.dodgeTargetY * 0.72;
    this.dodgeTilt = this.dodgeTargetTilt * 0.72;

    this.activeEgg = 'dodge-poke';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = Math.max(0.55, 0.95 - this.dodgeCombo * 0.08);
    this.comicBubbleText =
      DODGE_QUIPS[this.dodgeCombo % DODGE_QUIPS.length] ?? '略略略 戳不到~';
    this.notifyDiscover('dodge-poke');
  }

  private activateTickleLaugh(): void {
    this.activeEgg = 'tickle-laugh';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = TICKLE_DURATION;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.comicBubbleText = EGG_COMIC_TEXT.get('tickle-laugh') ?? null;
    this.notifyDiscover('tickle-laugh');
  }

  private activateDizzySpin(): void {
    this.activeEgg = 'dizzy-spin';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = DIZZY_DURATION;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.comicBubbleText = EGG_COMIC_TEXT.get('dizzy-spin') ?? null;
    this.notifyDiscover('dizzy-spin');
  }

  private activateSneezeWindup(): void {
    this.activeEgg = 'sneeze-blast';
    this.eggPhase = 'windup';
    this.eggElapsed = 0;
    this.eggDuration = SNEEZE_WINDUP_DURATION;
    this.squashTargetX = 0.92;
    this.squashTargetY = 1.08;
    this.comicBubbleText = '阿…阿…';
    this.notifyDiscover('sneeze-blast');
  }

  private activateBoopLaunch(): void {
    this.activeEgg = 'boop-boing';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = BOOP_ACTIVE_DURATION;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.squashVelX = -5.5;
    this.squashVelY = 8.2;
    this.comicBubbleText = EGG_COMIC_TEXT.get('boop-boing') ?? null;
    this.notifyDiscover('boop-boing');
  }

  private activateDisco(): void {
    this.activeEgg = 'three-finger-disco';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = DISCO_DURATION;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.comicBubbleText = EGG_COMIC_TEXT.get('three-finger-disco') ?? null;
    this.notifyDiscover('three-finger-disco');
  }

  private activatePatSleep(): void {
    this.activeEgg = 'pat-sleep-bubble';
    this.eggPhase = 'active';
    this.eggElapsed = 0;
    this.eggDuration = SLEEP_DURATION;
    this.squashTargetX = 1.05;
    this.squashTargetY = 0.95;
    this.comicBubbleText = EGG_COMIC_TEXT.get('pat-sleep-bubble') ?? null;
    this.notifyDiscover('pat-sleep-bubble');
  }

  private popSleepBubble(): void {
    this.activeEgg = null;
    this.eggPhase = 'idle';
    this.eggElapsed = 0;
    this.eggDuration = 0;
    this.startleRemaining = STARTLE_DURATION;
    this.dodgeY = 0.55;
    this.dodgeTilt = 0.28;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    this.squashVelX = -3.2;
    this.squashVelY = 5.5;
    this.comicBubbleText = '啪! 睡泡炸啦!';
  }

  private clearActiveEgg(): void {
    this.activeEgg = null;
    this.eggPhase = 'idle';
    this.eggElapsed = 0;
    this.eggDuration = 0;
    this.squashTargetX = 1;
    this.squashTargetY = 1;
    if (this.startleRemaining <= 0) {
      this.comicBubbleText = null;
    }
  }

  private notifyDiscover(id: EasterEggId): void {
    this.onDiscover?.(id);
  }
}
