import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig } from '../scene/CartoonFaceRig';

export type EasterEggId =
  | 'dodge-poke'
  | 'tickle-laugh'
  | 'pinch-squash'
  | 'dizzy-spin'
  | 'sneeze-blast'
  | 'boop-boing'
  | 'three-finger-disco'
  | 'pat-sleep-bubble';

export interface AnimalEasterEggFrame {
  activeEgg: EasterEggId | null;
  eggProgress: number;
  eggPhase: 'idle' | 'windup' | 'active';
  dodgeX: number;
  dodgeY: number;
  dodgeTilt: number;
  squashX: number;
  squashY: number;
  comicBubbleText: string | null;
}

export interface ActorFrameSnapshot {
  db: number;
  stretch: number;
  jitter: number;
  burstCharge: number;
  isBursting: boolean;
  tier: 'calm' | 'taunt' | 'talk' | 'shout' | 'burst';
  tauntIntensity?: number;
  escalationLevel?: 0 | 1 | 2 | 3 | 4;
  tauntBubbleText?: string | null;
  egg?: AnimalEasterEggFrame;
}

export interface AnimalActorProps {
  frameRef: { current: ActorFrameSnapshot };
  position?: [number, number, number];
  scale?: number;
}

export type MonkeyActorProps = AnimalActorProps;

const STEAM_COUNT = 22;
const RADAR_RING_COUNT = 4;

interface SteamPuff {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  baseScale: number;
}

function createRoundedRectGeometry(
  width: number,
  height: number,
  radius: number,
): THREE.ShapeGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 16);
}

function createCurlyTailGeometry(): THREE.ShapeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.72, -0.15, 0),
    new THREE.Vector3(1.32, 0.34, 0),
    new THREE.Vector3(1.48, 1.0, 0),
    new THREE.Vector3(1.16, 1.4, 0),
    new THREE.Vector3(0.88, 1.18, 0),
  ]);
  const pts = curve.getPoints(28);
  const halfThick = 0.11;
  const shape = new THREE.Shape();

  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const px = pts[i].x + nx * halfThick;
    const py = pts[i].y + ny * halfThick;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    shape.lineTo(pts[i].x - nx * halfThick, pts[i].y - ny * halfThick);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

function createSteamCloudGeometry(): THREE.ShapeGeometry {
  const lobes: readonly [number, number, number][] = [
    [-0.18, 0.0, 0.22],
    [0.18, 0.0, 0.22],
    [0.02, 0.14, 0.23],
    [-0.02, -0.1, 0.2],
  ];
  const samples = 48;
  const shape = new THREE.Shape();

  for (let i = 0; i < samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    let bestT = 0.16;

    for (let k = 0; k < lobes.length; k += 1) {
      const [cx, cy, r] = lobes[k];
      const proj = cx * dx + cy * dy;
      const distSq = cx * cx + cy * cy;
      const disc = proj * proj - (distSq - r * r);
      if (disc >= 0) {
        const hit = proj + Math.sqrt(disc);
        if (hit > bestT) {
          bestT = hit;
        }
      }
    }

    const px = dx * bestT;
    const py = dy * bestT;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

export function MonkeyActor({
  frameRef,
  position = [0, 0, 0],
  scale = 1,
}: MonkeyActorProps): JSX.Element {
  const actorRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const neckRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);
  const faceRigWrapRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftOuterEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightOuterEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const leftInnerEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightInnerEarMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const radarRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const radarMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const steamMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const colorsRef = useRef({
    cocoa: new THREE.Color('#9C6234'),
    tan: new THREE.Color('#F3C892'),
    redOuter: new THREE.Color('#FF2F38'),
    redInner: new THREE.Color('#FF8E85'),
    scratchOuter: new THREE.Color('#9C6234'),
    scratchInner: new THREE.Color('#F3C892'),
  });

  const animRef = useRef<{
    time: number;
    earInflation: number;
    earVel: number;
    screamBlend: number;
    hulaBlend: number;
    steamCooldown: number;
    sneezeSteamed: boolean;
    seed: number;
    dodgeX: number;
    dodgeY: number;
    dodgeTilt: number;
    squashX: number;
    squashY: number;
    tickleBlend: number;
    discoBlend: number;
    sleepBlend: number;
    dizzyBlend: number;
    boopSquishX: number;
    boopSquishY: number;
    boopLift: number;
    tauntBlend: number;
    lv1Blend: number;
    lv2Blend: number;
    wasSleeping: boolean;
    startleTimer: number;
    steam: SteamPuff[];
  }>({
    time: 0,
    earInflation: 1,
    earVel: 0,
    screamBlend: 0,
    hulaBlend: 0,
    steamCooldown: 0,
    sneezeSteamed: false,
    seed: 41,
    dodgeX: 0,
    dodgeY: 0,
    dodgeTilt: 0,
    squashX: 1,
    squashY: 1,
    tickleBlend: 0,
    discoBlend: 0,
    sleepBlend: 0,
    dizzyBlend: 0,
    boopSquishX: 1,
    boopSquishY: 1,
    boopLift: 0,
    tauntBlend: 0,
    lv1Blend: 0,
    lv2Blend: 0,
    wasSleeping: false,
    startleTimer: 0,
    steam: Array.from({ length: STEAM_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      baseScale: 0.7,
    })),
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 28);
    const body = createRoundedRectGeometry(1.74, 2.04, 0.84);
    const neck = createRoundedRectGeometry(0.98, 1.0, 0.46);
    const arm = createRoundedRectGeometry(0.36, 1.06, 0.17);
    const leg = createRoundedRectGeometry(0.4, 0.82, 0.19);
    const foot = createRoundedRectGeometry(0.54, 0.28, 0.13);
    const muzzle = createRoundedRectGeometry(1.52, 0.84, 0.4);
    const hairCurl = createRoundedRectGeometry(0.24, 0.48, 0.12);
    const tail = createCurlyTailGeometry();
    const radarRing = new THREE.RingGeometry(0.86, 1.0, 32);
    const steam = createSteamCloudGeometry();

    return {
      circle,
      body,
      neck,
      arm,
      leg,
      foot,
      muzzle,
      hairCurl,
      tail,
      radarRing,
      steam,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.neck.dispose();
      geometries.arm.dispose();
      geometries.leg.dispose();
      geometries.foot.dispose();
      geometries.muzzle.dispose();
      geometries.hairCurl.dispose();
      geometries.tail.dispose();
      geometries.radarRing.dispose();
      geometries.steam.dispose();
    };
  }, [geometries]);

  const nextRand = (): number => {
    const st = animRef.current;
    st.seed = (st.seed * 16807) % 2147483647;
    return (st.seed - 1) / 2147483646;
  };

  const spawnSteamPuff = (x: number, y: number, vx: number, vy: number, scaleVal: number): void => {
    const list = animRef.current.steam;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.age = 0;
        p.life = 0.85 + nextRand() * 0.55;
        p.baseScale = scaleVal;
        break;
      }
    }
  };

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
    const cols = colorsRef.current;
    state.time += dt;

    const stretch = Math.max(0, Math.min(1.4, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));
    const isBursting = snap.isBursting;

    const egg = snap.egg;
    const activeEgg = egg?.activeEgg ?? null;
    const eggPhase = egg?.eggPhase ?? 'idle';
    const eggProgress = Math.max(0, Math.min(1, egg?.eggProgress ?? 0));

    const rawTaunt = !activeEgg
      ? Math.max(0, Math.min(1, snap.tauntIntensity ?? (snap.tier === 'taunt' ? 1 : 0)))
      : 0;
    const isTaunt = rawTaunt > 0.12 && !activeEgg;

    // 4-stage progressive escalation level:
    // 0=calm/taunt, 1=drop hand + 1.22x ears, 2=1.85x pinkish ears + hands rising, 3=The Scream + 3.0x red radar, 4=steam + hula!
    const level: 0 | 1 | 2 | 3 | 4 = isBursting
      ? 4
      : isTaunt
        ? 0
        : (snap.escalationLevel ??
          (snap.tier === 'burst'
            ? 4
            : snap.tier === 'shout'
              ? stretch >= 0.65
                ? 3
                : 2
              : snap.tier === 'talk'
                ? 1
                : 0));
    const isHighRoar = level >= 3;

    // Startled jump if sleep bubble is interrupted into burst/shout/poke
    const isSleeping = activeEgg === 'pat-sleep-bubble';
    if (
      state.wasSleeping &&
      !isSleeping &&
      (isBursting || snap.tier === 'shout' || activeEgg === 'dodge-poke')
    ) {
      state.startleTimer = 0.52;
    }
    state.wasSleeping = isSleeping;
    if (state.startleTimer > 0) {
      state.startleTimer = Math.max(0, state.startleTimer - dt);
    }
    const startleU = state.startleTimer > 0 ? 1 - state.startleTimer / 0.52 : 0;
    const startleJump = state.startleTimer > 0 ? Math.sin(startleU * Math.PI) * 0.96 : 0;

    // Smooth blends for Taunt, Lv.1, Lv.2, Scream (Lv.3/4), Hula (Lv.4), and 8 Easter Eggs
    const blendRate = Math.min(1, dt * 11);
    state.tickleBlend += ((activeEgg === 'tickle-laugh' ? 1 : 0) - state.tickleBlend) * blendRate;
    state.discoBlend += ((activeEgg === 'three-finger-disco' ? 1 : 0) - state.discoBlend) * blendRate;
    state.sleepBlend += ((isSleeping ? 1 : 0) - state.sleepBlend) * Math.min(1, dt * 7);
    state.dizzyBlend += ((activeEgg === 'dizzy-spin' ? 1 : 0) - state.dizzyBlend) * blendRate;
    state.tauntBlend += ((isTaunt ? rawTaunt : 0) - state.tauntBlend) * Math.min(1, dt * 12);
    state.lv1Blend += ((level === 1 && !activeEgg ? 1 : 0) - state.lv1Blend) * blendRate;
    state.lv2Blend += ((level === 2 && !activeEgg ? 1 : 0) - state.lv2Blend) * blendRate;

    const tgtScream =
      level >= 3 && activeEgg !== 'tickle-laugh' && activeEgg !== 'three-finger-disco'
        ? 1.0
        : 0;
    state.screamBlend += (tgtScream - state.screamBlend) * Math.min(1, dt * 14);
    state.hulaBlend += ((level === 4 ? 1 : 0) - state.hulaBlend) * Math.min(1, dt * 11);

    // Dodge-poke targets
    const dodgeRate = Math.min(1, dt * 22);
    state.dodgeX += ((activeEgg === 'dodge-poke' ? (egg?.dodgeX ?? 0) : 0) - state.dodgeX) * dodgeRate;
    state.dodgeY += ((activeEgg === 'dodge-poke' ? (egg?.dodgeY ?? 0) : 0) - state.dodgeY) * dodgeRate;
    state.dodgeTilt +=
      ((activeEgg === 'dodge-poke' ? (egg?.dodgeTilt ?? 0) : 0) - state.dodgeTilt) * dodgeRate;

    // Pinch-squash targets
    const squashRate = Math.min(1, dt * 18);
    const tgtSquashX =
      activeEgg === 'pinch-squash' ? Math.max(0.5, Math.min(1.9, egg?.squashX ?? 1)) : 1;
    const tgtSquashY =
      activeEgg === 'pinch-squash' ? Math.max(0.5, Math.min(1.85, egg?.squashY ?? 1)) : 1;
    state.squashX += (tgtSquashX - state.squashX) * squashRate;
    state.squashY += (tgtSquashY - state.squashY) * squashRate;

    // Boop-boing pancake windup & rocket launch
    let tgtBoopX = 1;
    let tgtBoopY = 1;
    let tgtBoopLift = 0;
    if (activeEgg === 'boop-boing') {
      if (eggPhase === 'windup') {
        tgtBoopX = egg?.squashX ?? 1.45;
        tgtBoopY = egg?.squashY ?? 0.48;
      } else if (eggPhase === 'active') {
        const p = eggProgress;
        if (p < 0.66) {
          const arc = Math.sin((p / 0.66) * Math.PI);
          tgtBoopLift = arc * 2.45;
          tgtBoopX = p < 0.2 ? 0.78 : 1 - arc * 0.1;
          tgtBoopY = p < 0.2 ? 1.32 : 1 + arc * 0.14;
        } else if (p < 0.88) {
          const bounce = Math.sin(((p - 0.66) / 0.22) * Math.PI);
          tgtBoopLift = bounce * 0.56;
          tgtBoopX = p < 0.72 ? 1.24 : 1;
          tgtBoopY = p < 0.72 ? 0.78 : 1;
        } else {
          tgtBoopLift = Math.sin(((p - 0.88) / 0.12) * Math.PI) * 0.14;
        }
      }
    }
    const boopRate = Math.min(1, dt * 20);
    state.boopSquishX += (tgtBoopX - state.boopSquishX) * boopRate;
    state.boopSquishY += (tgtBoopY - state.boopSquishY) * boopRate;
    state.boopLift += (tgtBoopLift - state.boopLift) * Math.min(1, dt * 26);

    // Sneeze-blast windup & explosive steam sneeze
    let sneezeHeadX = 0;
    let sneezeHeadY = 0;
    let sneezeTilt = 0;
    let sneezeRecoilX = 0;
    let sneezeRecoilY = 0;
    let sneezeScaleX = 1;
    let sneezeScaleY = 1;
    if (activeEgg === 'sneeze-blast') {
      if (eggPhase === 'windup') {
        state.sneezeSteamed = false;
        const w = Math.min(1, 0.35 + eggProgress * 0.65);
        sneezeHeadY = 0.22 * w;
        sneezeHeadX = Math.sin(state.time * 62) * 0.055;
        sneezeTilt = 0.28 * w + Math.sin(state.time * 54) * 0.04;
        sneezeScaleX = 1 + 0.08 * w;
        sneezeScaleY = 1 - 0.08 * w;
      } else if (eggPhase === 'active') {
        const snapWave = Math.sin(Math.min(1, eggProgress * 2.2) * Math.PI);
        const decay = Math.max(0, 1 - eggProgress * 1.15);
        sneezeHeadY = -0.3 * decay;
        sneezeHeadX = 0.28 * decay;
        sneezeTilt = -0.38 * decay;
        sneezeRecoilX = -0.4 * snapWave;
        sneezeRecoilY = 0.56 * snapWave;
        if (!state.sneezeSteamed) {
          for (let k = 0; k < 6; k += 1) {
            spawnSteamPuff(
              (nextRand() - 0.5) * 0.6,
              3.4 + nextRand() * 0.5,
              (nextRand() - 0.5) * 2.6,
              2.2 + nextRand() * 1.8,
              0.75 + nextRand() * 0.5,
            );
          }
          state.sneezeSteamed = true;
        }
      }
    } else {
      state.sneezeSteamed = false;
    }

    // Progressive Oversized Round Ears:
    // Calm / Taunt (Lv.0) = 1.0x normal cocoa/tan (ZERO inflation!)
    // Lv.1 = slight 1.22x puff
    // Lv.2 = 1.85x pinkish ears
    // Lv.3 = 3.0x glowing red radar balloons
    // Lv.4 = 3.45x max glowing red radar balloons + steam!
    const targetInflation = isTaunt
      ? 1.0
      : level === 4
        ? 3.45
        : level === 3
          ? 3.0
          : level === 2
            ? 1.85
            : level === 1
              ? 1.22
              : 1.0 + startleJump * 0.35;
    const acc = (targetInflation - state.earInflation) * 96 - state.earVel * 7.2;
    state.earVel += acc * dt;
    state.earInflation = Math.max(0.88, state.earInflation + state.earVel * dt);

    const balloonPulse = isHighRoar ? Math.sin(state.time * 34) * (0.09 + jitter * 0.07) : 0;
    const sleepEarShrink = 1 - state.sleepBlend * 0.14;
    const earScale = (state.earInflation + balloonPulse) * sleepEarShrink;

    // Ears slide outward as they balloon (and droop slightly in sleep!)
    const earOffsetX = 0.96 + (state.earInflation - 1) * 0.38;
    const earOffsetY = 0.16 - state.sleepBlend * 0.16;
    const calmEarWiggle =
      snap.tier === 'calm' && !activeEgg && Math.sin(state.time * 1.8) > 0.9
        ? Math.sin(state.time * 24) * 0.08
        : 0;

    if (leftEarRef.current) {
      leftEarRef.current.position.set(-earOffsetX, earOffsetY + calmEarWiggle, -0.06);
      leftEarRef.current.scale.set(earScale, earScale * (1 - balloonPulse * 0.35), 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.position.set(earOffsetX, earOffsetY, -0.06);
      rightEarRef.current.scale.set(earScale, earScale * (1 - balloonPulse * 0.35), 1);
    }

    // Blush ears progressively: 0 at Lv.0/Taunt/Lv.1 -> pinkish (~0.45) at Lv.2 -> full glowing red (1.0) at Lv.3/4!
    const redness = isTaunt
      ? 0
      : level === 4
        ? 1.0
        : level === 3
          ? 0.95
          : level === 2
            ? 0.45
            : 0;
    cols.scratchOuter.copy(cols.cocoa).lerp(cols.redOuter, redness);
    cols.scratchInner.copy(cols.tan).lerp(cols.redInner, redness);

    if (leftOuterEarMatRef.current) {
      leftOuterEarMatRef.current.color.copy(cols.scratchOuter);
    }
    if (rightOuterEarMatRef.current) {
      rightOuterEarMatRef.current.color.copy(cols.scratchOuter);
    }
    if (leftInnerEarMatRef.current) {
      leftInnerEarMatRef.current.color.copy(cols.scratchInner);
    }
    if (rightInnerEarMatRef.current) {
      rightInnerEarMatRef.current.color.copy(cols.scratchInner);
    }

    // Pulsing red radar wave rings radiating ONLY at Lv.3 / Lv.4!
    const showRadar = level >= 3 && !isTaunt;
    for (let i = 0; i < RADAR_RING_COUNT; i += 1) {
      const ring = radarRingRefs.current[i];
      const mat = radarMatRefs.current[i];
      if (!ring || !mat) {
        continue;
      }
      if (!showRadar) {
        ring.visible = false;
        continue;
      }
      const side = i % 2 === 0 ? -1 : 1;
      const phaseOffset = i >= 2 ? 0.5 : 0;
      const cycle = (state.time * (isBursting ? 2.5 : 1.6) + phaseOffset) % 1;
      ring.visible = true;
      ring.position.set(side * earOffsetX, earOffsetY, -0.14);
      const rScale = 0.52 * earScale * (1 + cycle * 1.15);
      ring.scale.set(rScale, rScale, 1);
      mat.opacity = (1 - cycle) * redness * 0.68;
    }

    // Dizzy, Disco, Tickle, and Burst Hula Dance!
    const dizzyX = state.dizzyBlend * Math.sin(state.time * 4.2) * 0.42;
    const dizzyY = state.dizzyBlend * Math.sin(state.time * 8.4) * 0.14;
    const dizzyTilt = state.dizzyBlend * Math.sin(state.time * 4.2 + 0.5) * 0.24;

    const discoBeat = state.time * 13.8;
    const discoX = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.38;
    const discoBounce = state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.28;
    const discoTilt = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.18;

    const tickleRot =
      state.tickleBlend * (Math.PI * 0.45 + Math.sin(state.time * 28) * 0.15);
    const tickleOffsetX = state.tickleBlend * (-0.72 + Math.sin(state.time * 22) * 0.12);
    const tickleOffsetY = state.tickleBlend * (0.72 + Math.abs(Math.cos(state.time * 30)) * 0.12);

    const hulaBounce =
      state.hulaBlend * Math.abs(Math.sin(state.time * 18)) * 0.26 +
      (level === 3 ? Math.abs(Math.sin(state.time * 12)) * 0.12 : 0);

    const totalLift = hulaBounce + state.boopLift + sneezeRecoilY + startleJump + discoBounce;
    const actorPosX =
      dizzyX + discoX + sneezeRecoilX + tickleOffsetX + state.dodgeX * 0.22;
    const actorPosY = -1.2 + totalLift + dizzyY + tickleOffsetY;
    const actorRotZ = tickleRot + dizzyTilt + discoTilt + state.dodgeTilt * 0.26;

    if (actorRef.current) {
      actorRef.current.position.set(actorPosX, actorPosY, 0);
      actorRef.current.rotation.z = actorRotZ;
      actorRef.current.scale.set(state.boopSquishX, state.boopSquishY, 1);
    }

    // Ground shadow stays planted at y = -1.2
    if (shadowRef.current) {
      const alt = Math.max(0, totalLift);
      const sScale = Math.max(0.42, 1 - alt * 0.24) * (1 + (state.boopSquishX - 1) * 0.45);
      shadowRef.current.position.set(actorPosX * 0.65, -1.2, -0.55);
      shadowRef.current.scale.set(1.48 * sScale, 0.22 * sScale, 1);
    }

    // Torso: frantic hula hip-shake dance during isBursting!
    const hulaSwayX = state.hulaBlend * Math.sin(state.time * 20) * 0.46;
    const hulaTiltZ = -state.hulaBlend * Math.sin(state.time * 20) * 0.26;
    if (bodyRef.current) {
      const breathFreq = state.sleepBlend > 0.4 ? 1.4 : 2.6;
      const breathAmp = state.sleepBlend > 0.4 ? 0.045 : 0.026;
      const breathe = Math.sin(state.time * breathFreq) * breathAmp;
      bodyRef.current.position.set(hulaSwayX, 1.62, 0);
      bodyRef.current.rotation.z = hulaTiltZ;
      bodyRef.current.scale.set(
        1 - breathe + (state.squashX - 1) * 0.14,
        1 + breathe + (state.squashY - 1) * 0.12,
        1,
      );
    }

    // Big adorable chibi head at local y = 3.20 (world y = 2.0 in calm!)
    // Taunt: leans curiously toward cupped right ear ("啊？大点声听不见~")!
    // Lv.3/4: squeezed narrow into Edvard Munch's *The Scream* peanut-head with jaw dropping toward belly!
    const calmBob = Math.sin(state.time * (state.sleepBlend > 0.4 ? 1.4 : 2.6)) * 0.028;
    const headShake = isHighRoar ? Math.sin(state.time * 56) * (0.04 + jitter * 0.03) : 0;
    const discoHeadBob = -state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.14;
    const headPosX =
      headShake + state.dodgeX * 0.85 + sneezeHeadX - hulaSwayX * 0.22 + state.tauntBlend * -0.14;
    const headPosY =
      3.2 +
      calmBob +
      state.dodgeY * 0.65 +
      sneezeHeadY +
      discoHeadBob -
      state.sleepBlend * 0.06 -
      state.tauntBlend * 0.05;

    if (headRef.current) {
      const calmTilt =
        (snap.tier === 'calm' && !activeEgg ? -0.11 + Math.sin(state.time * 1.1) * 0.045 : 0) +
        state.sleepBlend * -0.14;
      const tauntTilt = state.tauntBlend * (-0.18 + Math.sin(state.time * 3.5) * 0.04);
      const tickleShake = state.tickleBlend * Math.sin(state.time * 32) * 0.18;

      // Edvard Munch *The Scream* narrow vertical peanut-head squeeze at Lv.3/4!
      const screamScaleX = 1 - state.screamBlend * 0.26 - state.lv2Blend * 0.05;
      const screamScaleY = 1 + state.screamBlend * 0.34 + state.lv2Blend * 0.07;
      const tauntLeanIn = 1 + state.tauntBlend * 0.05;

      headRef.current.position.set(headPosX, headPosY, 0.18 + state.tauntBlend * 0.08);
      headRef.current.rotation.z =
        calmTilt +
        tauntTilt +
        state.dodgeTilt * 0.86 +
        sneezeTilt +
        tickleShake -
        state.discoBlend * Math.sin(discoBeat * 0.5) * 0.2 +
        state.dizzyBlend * Math.sin(state.time * 4.2 - 0.5) * 0.25 +
        state.hulaBlend * Math.sin(state.time * 20) * 0.12;
      headRef.current.scale.set(
        screamScaleX * tauntLeanIn * state.squashX * sneezeScaleX,
        screamScaleY * tauntLeanIn * state.squashY * sneezeScaleY,
        1,
      );
    }

    // Dynamic cocoa neck bridge linking torso top to head bottom (stays connected even in hula sway & dodge-poke!)
    if (neckRef.current) {
      const baseX = hulaSwayX * 0.68;
      const baseY = 2.16;
      const topX = headPosX * 0.9;
      const topY = headPosY - 0.42;
      const dx = topX - baseX;
      const dy = topY - baseY;
      const dist = Math.hypot(dx, dy);
      neckRef.current.position.set((baseX + topX) * 0.5, (baseY + topY) * 0.5, 0.04);
      neckRef.current.rotation.z = -Math.atan2(dx, Math.max(0.15, dy));
      neckRef.current.scale.set(1, Math.max(0.75, dist + 0.55), 1);
    }

    // Jaw-dropping muzzle stretch toward belly during *The Scream*!
    if (muzzleRef.current) {
      muzzleRef.current.position.set(0, -0.26 - state.screamBlend * 0.34, 0.05);
      muzzleRef.current.scale.set(
        1 - state.screamBlend * 0.14,
        1 + state.screamBlend * 0.62,
        1,
      );
    }
    if (faceRigWrapRef.current) {
      faceRigWrapRef.current.position.set(0, -state.screamBlend * 0.1, 0);
      faceRigWrapRef.current.scale.set(1, 1 + state.screamBlend * 0.18, 1);
    }

    // Arms & Hands:
    // - Calm / Sleep: RIGHT hand rests innocently near cheek (+2.86), LEFT hand relaxed (-0.26)
    // - Taunt: RIGHT hand cups right behind right ear (+2.74 listening!), LEFT hand lazily scratches belly (+0.72)!
    // - Lv.1: drops hand down alertly (-0.38 / +0.42)
    // - Lv.2: both hands rise halfway toward face (-2.05 / +2.05)
    // - Lv.3 / Lv.4 (*The Scream*): BOTH hands slap tightly onto cheeks (-3.18 / +3.18) shaking violently!
    // - Tickle-laugh: BOTH hands clutch belly!
    // - Three-finger-disco: Saturday Night Fever alternating pumps!
    const calmPoseWeight = Math.max(
      0,
      1 -
        state.tauntBlend -
        state.lv1Blend -
        state.lv2Blend -
        state.screamBlend -
        state.tickleBlend -
        state.discoBlend -
        state.dizzyBlend,
    );
    const screamVib = state.screamBlend * Math.sin(state.time * 48) * 0.1;

    const calmLeftRot = -0.26 + Math.sin(state.time * 2.2) * 0.05;
    const calmRightRot = 2.86 + Math.sin(state.time * 2.2) * 0.04;

    // Taunt: left hand lazily scratches belly, right hand cups behind right ear ("啊？听不见~")!
    const tauntLeftRot = 0.72 + Math.sin(state.time * 10.5) * 0.16;
    const tauntRightRot = 2.74 + Math.sin(state.time * 6.5) * 0.08;

    const lv1LeftRot = -0.38 + Math.sin(state.time * 12) * 0.08;
    const lv1RightRot = 0.42 - Math.sin(state.time * 12) * 0.08;

    const lv2LeftRot = -2.08 + Math.sin(state.time * 20) * 0.14;
    const lv2RightRot = 2.08 - Math.sin(state.time * 20) * 0.14;

    const screamLeftRot = -3.18 + screamVib;
    const screamRightRot = 3.18 - screamVib;

    const tickleLeftRot = 0.72 + Math.sin(state.time * 30) * 0.22;
    const tickleRightRot = -0.72 - Math.sin(state.time * 30) * 0.22;

    const discoLeftRot = -2.2 + Math.sin(discoBeat) * 1.1;
    const discoRightRot = 2.2 + Math.sin(discoBeat) * 1.1;

    const dizzyLeftRot = -1.35 + Math.sin(state.time * 5.2) * 0.55;
    const dizzyRightRot = 1.35 + Math.cos(state.time * 5.2) * 0.55;

    const dodgeFlare = activeEgg === 'dodge-poke' ? 1.15 : 0;

    const finalLeftRot =
      calmLeftRot * calmPoseWeight +
      tauntLeftRot * state.tauntBlend +
      lv1LeftRot * state.lv1Blend +
      lv2LeftRot * state.lv2Blend +
      screamLeftRot * state.screamBlend +
      tickleLeftRot * state.tickleBlend +
      discoLeftRot * state.discoBlend +
      dizzyLeftRot * state.dizzyBlend -
      dodgeFlare;

    const finalRightRot =
      calmRightRot * calmPoseWeight +
      tauntRightRot * state.tauntBlend +
      lv1RightRot * state.lv1Blend +
      lv2RightRot * state.lv2Blend +
      screamRightRot * state.screamBlend +
      tickleRightRot * state.tickleBlend +
      discoRightRot * state.discoBlend +
      dizzyRightRot * state.dizzyBlend +
      (dodgeFlare > 0 ? -1.4 : 0);

    // Z layering: bring paws cleanly in front for cheek-rest, belly-scratch, ear-cup, and Scream cheek-slap!
    const leftArmZ =
      0.06 +
      state.screamBlend * 0.34 +
      state.tickleBlend * 0.16 +
      state.tauntBlend * 0.2;
    const rightArmZ =
      0.06 +
      Math.max(calmPoseWeight * 0.32, state.screamBlend * 0.34, state.tauntBlend * 0.28) +
      state.tickleBlend * 0.16;

    if (leftArmRef.current) {
      leftArmRef.current.position.set(
        -0.76 + state.screamBlend * 0.12 - hulaSwayX * 0.55,
        0.42,
        leftArmZ,
      );
      leftArmRef.current.rotation.z = finalLeftRot - hulaTiltZ;
    }
    if (rightArmRef.current) {
      rightArmRef.current.position.set(
        0.76 - state.screamBlend * 0.12 + state.tauntBlend * 0.16 - hulaSwayX * 0.55,
        0.42 + state.tauntBlend * 0.2,
        rightArmZ,
      );
      rightArmRef.current.rotation.z = finalRightRot - hulaTiltZ;
    }

    // Legs: kick wildly in tickle-laugh, hula bounce in burst, disco groove!
    const hulaKneeL = state.hulaBlend * Math.sin(state.time * 20) * 0.28;
    const hulaKneeR = -state.hulaBlend * Math.sin(state.time * 20) * 0.28;
    const tickleKickL = state.tickleBlend * Math.sin(state.time * 34) * 0.72;
    const tickleKickR = state.tickleBlend * Math.sin(state.time * 34 + 2.2) * 0.72;
    const discoStepL = state.discoBlend * Math.sin(discoBeat) * 0.28;
    const discoStepR = -state.discoBlend * Math.sin(discoBeat) * 0.28;

    if (leftLegRef.current) {
      leftLegRef.current.rotation.z = hulaKneeL + tickleKickL + discoStepL;
    }
    if (rightLegRef.current) {
      rightLegRef.current.rotation.z = hulaKneeR + tickleKickR + discoStepR;
    }

    if (tailRef.current) {
      tailRef.current.rotation.z =
        Math.sin(state.time * (isBursting ? 20 : state.discoBlend > 0.3 ? 13.8 : 3.2)) *
        (0.14 + stretch * 0.28 + state.hulaBlend * 0.35);
    }

    // Cartoon White Steam Puffs blast during Lv.4 Burst (and light puffs at peak Lv.3) — zero in calm/taunt/Lv.1/Lv.2!
    state.steamCooldown -= dt;
    if (level === 4 && state.steamCooldown <= 0) {
      spawnSteamPuff(
        (nextRand() - 0.5) * 0.55,
        4.35,
        (nextRand() - 0.5) * 1.2,
        2.7 + nextRand() * 1.5,
        0.8 + nextRand() * 0.55,
      );
      const side = nextRand() > 0.5 ? 1 : -1;
      spawnSteamPuff(
        side * (earOffsetX + 0.35),
        3.55,
        side * (1.3 + nextRand() * 1.1),
        2.1 + nextRand() * 1.0,
        0.68 + nextRand() * 0.45,
      );
      state.steamCooldown = 0.085;
    } else if (level === 3 && state.steamCooldown <= 0) {
      spawnSteamPuff(
        (nextRand() - 0.5) * 0.5,
        4.25,
        (nextRand() - 0.5) * 0.8,
        2.1 + nextRand() * 0.9,
        0.58 + nextRand() * 0.38,
      );
      state.steamCooldown = 0.22;
    }

    for (let i = 0; i < STEAM_COUNT; i += 1) {
      const p = state.steam[i];
      const mesh = steamRefs.current[i];
      const mat = steamMatRefs.current[i];
      if (!mesh || !mat) {
        continue;
      }
      if (!p.active) {
        mesh.visible = false;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        mesh.visible = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - Math.min(0.8, dt * 1.5);
      p.vy += 0.65 * dt;

      const t = p.age / p.life;
      const grow = p.baseScale * (0.45 + t * 1.38);
      mesh.visible = true;
      mesh.position.set(p.x, p.y, 0.68 + (i % 5) * 0.02);
      mesh.scale.setScalar(grow);
      mat.opacity = t < 0.15 ? (t / 0.15) * 0.92 : (1 - t) * 0.92;
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Ground flat shadow anchored at y = -1.2 */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, -1.2, -0.55]} scale={[1.48, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Actor pivoted at feet (local y = 0 -> world y = -1.2, calm head center local y = 3.2 -> world y = 2.0) */}
      <group ref={actorRef} position={[0, -1.2, 0]}>
        {/* Playful Curly Monkey Tail */}
        <group ref={tailRef} position={[0.48, 0.98, -0.32]}>
          <mesh geometry={geometries.tail}>
            <meshBasicMaterial color="#7E4C25" toneMapped={false} />
          </mesh>
        </group>

        {/* Articulated Legs & Cute Tan Feet touching local y = 0 */}
        <group ref={leftLegRef} position={[-0.46, 0.82, -0.06]}>
          <mesh geometry={geometries.leg} position={[0, -0.36, 0]}>
            <meshBasicMaterial color="#875228" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.foot} position={[-0.1, -0.68, 0.03]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightLegRef} position={[0.46, 0.82, -0.06]}>
          <mesh geometry={geometries.leg} position={[0, -0.36, 0]}>
            <meshBasicMaterial color="#875228" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.foot} position={[0.1, -0.68, 0.03]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        {/* Warm Cocoa Body + Tan Belly + Cheek-Resting / Scream-Slapping Arms */}
        <group ref={bodyRef} position={[0, 1.62, 0]}>
          <group ref={leftArmRef} position={[-0.76, 0.42, 0.06]} rotation={[0, 0, -0.26]}>
            <mesh geometry={geometries.arm} position={[0, -0.42, 0]}>
              <meshBasicMaterial color="#8E582C" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0, -0.92, 0.02]} scale={[0.24, 0.22, 1]}>
              <meshBasicMaterial color="#F3C892" toneMapped={false} />
            </mesh>
          </group>

          <group ref={rightArmRef} position={[0.76, 0.42, 0.36]} rotation={[0, 0, 2.86]}>
            <mesh geometry={geometries.arm} position={[0, -0.42, 0]}>
              <meshBasicMaterial color="#8E582C" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0, -0.92, 0.02]} scale={[0.24, 0.22, 1]}>
              <meshBasicMaterial color="#F3C892" toneMapped={false} />
            </mesh>
          </group>

          <mesh geometry={geometries.body}>
            <meshBasicMaterial color="#9C6234" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.18, 0.04]} scale={[0.56, 0.66, 1]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        {/* Seamless Cocoa Neck Bridge */}
        <mesh ref={neckRef} geometry={geometries.neck} position={[0, 2.48, 0.04]}>
          <meshBasicMaterial color="#9C6234" toneMapped={false} />
        </mesh>

        {/* Big Wide-Eyed Chibi Monkey Head + Glowing Red Radar Balloon Ears + The Scream Mask */}
        <group ref={headRef} position={[0, 3.2, 0.18]}>
          {/* Red Radar Balloon Rings */}
          {Array.from({ length: RADAR_RING_COUNT }, (_, idx) => (
            <mesh
              key={`radar-ring-${idx}`}
              ref={(el) => {
                radarRingRefs.current[idx] = el;
              }}
              geometry={geometries.radarRing}
              visible={false}
            >
              <meshBasicMaterial
                ref={(el) => {
                  radarMatRefs.current[idx] = el;
                }}
                color="#FF4747"
                transparent
                opacity={0.5}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}

          {/* Left Giant Inflating Radar Balloon Ear */}
          <group ref={leftEarRef} position={[-0.96, 0.16, -0.06]}>
            <mesh geometry={geometries.circle} scale={[0.46, 0.46, 1]}>
              <meshBasicMaterial ref={leftOuterEarMatRef} color="#9C6234" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0.02, 0, 0.02]} scale={[0.3, 0.3, 1]}>
              <meshBasicMaterial ref={leftInnerEarMatRef} color="#F3C892" toneMapped={false} />
            </mesh>
          </group>

          {/* Right Giant Inflating Radar Balloon Ear */}
          <group ref={rightEarRef} position={[0.96, 0.16, -0.06]}>
            <mesh geometry={geometries.circle} scale={[0.46, 0.46, 1]}>
              <meshBasicMaterial ref={rightOuterEarMatRef} color="#9C6234" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[-0.02, 0, 0.02]} scale={[0.3, 0.3, 1]}>
              <meshBasicMaterial ref={rightInnerEarMatRef} color="#F3C892" toneMapped={false} />
            </mesh>
          </group>

          {/* Playful Top Hair Tufts */}
          <mesh geometry={geometries.hairCurl} position={[-0.12, 1.0, -0.02]} rotation={[0, 0, 0.25]}>
            <meshBasicMaterial color="#9C6234" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.hairCurl} position={[0.16, 0.98, -0.02]} rotation={[0, 0, -0.35]}>
            <meshBasicMaterial color="#9C6234" toneMapped={false} />
          </mesh>

          {/* Big Round Cocoa Chibi Head Base (~2.04u wide x ~1.90u tall) */}
          <mesh geometry={geometries.circle} scale={[1.02, 0.95, 1]}>
            <meshBasicMaterial color="#9C6234" toneMapped={false} />
          </mesh>

          {/* Iconic Heart/Peanut Tan Face Mask */}
          <mesh geometry={geometries.circle} position={[-0.34, 0.2, 0.04]} scale={[0.48, 0.48, 1]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.34, 0.2, 0.04]} scale={[0.48, 0.48, 1]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
          <mesh ref={muzzleRef} geometry={geometries.muzzle} position={[0, -0.26, 0.05]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>

          {/* Cute Cocoa Nostrils */}
          <mesh geometry={geometries.circle} position={[-0.09, -0.02, 0.09]} scale={[0.045, 0.032, 1]}>
            <meshBasicMaterial color="#6D3F1C" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.09, -0.02, 0.09]} scale={[0.045, 0.032, 1]}>
            <meshBasicMaterial color="#6D3F1C" toneMapped={false} />
          </mesh>

          {/* Large Close-Up Cartoon Face with Extra-Massive Scream Mouth */}
          <group ref={faceRigWrapRef}>
            <CartoonFaceRig
              frameRef={frameRef}
              position={[0, 0.04, 0.18]}
              scale={1.34}
              eyeSpread={0.34}
              eyeY={0.2}
              mouthY={-0.28}
              cheekSpread={0.54}
              cheekY={-0.08}
              cheekColor="#FF7C8B"
              mouthScaleMultiplier={1.42}
            />
          </group>
        </group>

        {/* Pre-allocated Zero-GC Cartoon White Steam Puff Pool */}
        <group>
          {Array.from({ length: STEAM_COUNT }, (_, idx) => (
            <mesh
              key={`monkey-steam-${idx}`}
              ref={(el) => {
                steamRefs.current[idx] = el;
              }}
              geometry={geometries.steam}
              visible={false}
            >
              <meshBasicMaterial
                ref={(el) => {
                  steamMatRefs.current[idx] = el;
                }}
                color="#FFFFFF"
                transparent
                opacity={0.9}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}
