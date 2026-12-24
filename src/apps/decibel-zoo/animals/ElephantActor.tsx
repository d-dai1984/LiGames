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

export type ElephantActorProps = AnimalActorProps;

const TRUNK_SEGMENTS = 12;
const BLAST_PARTICLE_COUNT = 30;

const BLAST_COLORS = [
  '#FF6B8B',
  '#FFD426',
  '#4CE8B8',
  '#FF9B3D',
  '#FFFFFF',
  '#FF85B3',
] as const;

interface TrunkParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  age: number;
  life: number;
  size: number;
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

function createElephantEarGeometry(width: number, height: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, height * 0.34);
  shape.bezierCurveTo(
    width * 0.58,
    height * 0.72,
    width * 1.08,
    height * 0.45,
    width * 0.96,
    -height * 0.08,
  );
  shape.bezierCurveTo(
    width * 0.85,
    -height * 0.62,
    width * 0.32,
    -height * 0.64,
    0,
    -height * 0.34,
  );
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 18);
}

function createHeartGeometry(size: number): THREE.ShapeGeometry {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s * 0.72);
  shape.bezierCurveTo(-s * 1.08, -s * 0.1, -s * 0.95, s * 0.88, 0, s * 0.32);
  shape.bezierCurveTo(s * 0.95, s * 0.88, s * 1.08, -s * 0.1, 0, -s * 0.72);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 12);
}

function createStarGeometry(radius: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.46;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export function ElephantActor({
  frameRef,
  position = [0, 0, 0],
  scale = 1,
}: ElephantActorProps): JSX.Element {
  const actorRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const neckRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftEarBlurRef = useRef<THREE.Mesh>(null);
  const rightEarBlurRef = useRef<THREE.Mesh>(null);
  const trunkSegRefs = useRef<(THREE.Group | null)[]>([]);
  const trunkTipRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const legRefs = useRef<(THREE.Group | null)[]>([]);
  const blastMeshRefs = useRef<(THREE.Mesh | null)[]>([]);

  const animRef = useRef<{
    time: number;
    uncurl: number;
    uncurlVel: number;
    recoilBlend: number;
    blastCooldown: number;
    sneezeBlasted: boolean;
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
    wasSleeping: boolean;
    startleTimer: number;
    particles: TrunkParticle[];
  }>({
    time: 0,
    uncurl: 0,
    uncurlVel: 0,
    recoilBlend: 0,
    blastCooldown: 0,
    sneezeBlasted: false,
    seed: 17,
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
    wasSleeping: false,
    startleTimer: 0,
    particles: Array.from({ length: BLAST_PARTICLE_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      rot: 0,
      vRot: 0,
      age: 0,
      life: 1,
      size: 0.25,
    })),
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 24);
    const body = createRoundedRectGeometry(2.48, 2.16, 0.96);
    const neck = createRoundedRectGeometry(1.42, 1.0, 0.56);
    const leg = createRoundedRectGeometry(0.5, 0.96, 0.22);
    const head = createRoundedRectGeometry(2.1, 1.88, 0.88);
    const earOuter = createElephantEarGeometry(1.5, 1.76);
    const earInner = createElephantEarGeometry(1.06, 1.24);
    const trunkSeg = createRoundedRectGeometry(0.4, 0.54, 0.19);
    const trunkCrease = createRoundedRectGeometry(0.22, 0.05, 0.025);
    const trunkNozzle = createRoundedRectGeometry(0.46, 0.28, 0.13);
    const tailStem = createRoundedRectGeometry(0.11, 0.62, 0.05);
    const heart = createHeartGeometry(0.25);
    const star = createStarGeometry(0.23);
    const confettiPill = createRoundedRectGeometry(0.34, 0.15, 0.07);

    return {
      circle,
      body,
      neck,
      leg,
      head,
      earOuter,
      earInner,
      trunkSeg,
      trunkCrease,
      trunkNozzle,
      tailStem,
      heart,
      star,
      confettiPill,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.neck.dispose();
      geometries.leg.dispose();
      geometries.head.dispose();
      geometries.earOuter.dispose();
      geometries.earInner.dispose();
      geometries.trunkSeg.dispose();
      geometries.trunkCrease.dispose();
      geometries.trunkNozzle.dispose();
      geometries.tailStem.dispose();
      geometries.heart.dispose();
      geometries.star.dispose();
      geometries.confettiPill.dispose();
    };
  }, [geometries]);

  const nextRand = (): number => {
    const st = animRef.current;
    st.seed = (st.seed * 16807) % 2147483647;
    return (st.seed - 1) / 2147483646;
  };

  const spawnTrunkBlast = (
    tipX: number,
    tipY: number,
    dirX: number,
    dirY: number,
    count: number,
    power: number,
  ): void => {
    const list = animRef.current.particles;
    let spawned = 0;
    for (let i = 0; i < list.length && spawned < count; i += 1) {
      const p = list[i];
      if (!p.active) {
        const spread = (nextRand() - 0.5) * 0.78;
        const cos = Math.cos(spread);
        const sin = Math.sin(spread);
        const vxDir = dirX * cos - dirY * sin;
        const vyDir = dirX * sin + dirY * cos;
        const speed = (4.8 + nextRand() * 5.2) * power;
        p.active = true;
        p.x = tipX;
        p.y = tipY;
        p.vx = vxDir * speed;
        p.vy = vyDir * speed + 1.25;
        p.rot = nextRand() * Math.PI * 2;
        p.vRot = (nextRand() - 0.5) * 12;
        p.age = 0;
        p.life = 0.75 + nextRand() * 0.65;
        p.size = 0.76 + nextRand() * 0.78;
        spawned += 1;
      }
    }
  };

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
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

    // 4-stage progressive escalation level (0=calm/taunt, 1=half uncurl puff, 2=waving 1.7x + ear flap, 3=S-firehose blast, 4=1-leg recoil)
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
    const startleJump = state.startleTimer > 0 ? Math.sin(startleU * Math.PI) * 0.92 : 0;

    // Smooth egg, taunt & burst blends
    const blendRate = Math.min(1, dt * 11);
    state.tickleBlend += ((activeEgg === 'tickle-laugh' ? 1 : 0) - state.tickleBlend) * blendRate;
    state.discoBlend += ((activeEgg === 'three-finger-disco' ? 1 : 0) - state.discoBlend) * blendRate;
    state.sleepBlend += ((isSleeping ? 1 : 0) - state.sleepBlend) * Math.min(1, dt * 7);
    state.dizzyBlend += ((activeEgg === 'dizzy-spin' ? 1 : 0) - state.dizzyBlend) * blendRate;
    state.recoilBlend += ((level === 4 ? 1 : 0) - state.recoilBlend) * Math.min(1, dt * 10);
    state.tauntBlend += ((isTaunt ? rawTaunt : 0) - state.tauntBlend) * Math.min(1, dt * 12);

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

    // Sneeze-blast windup & explosive trunk blast
    let sneezeHeadX = 0;
    let sneezeHeadY = 0;
    let sneezeTilt = 0;
    let sneezeRecoilX = 0;
    let sneezeRecoilY = 0;
    let sneezeScaleX = 1;
    let sneezeScaleY = 1;
    let sneezeUncurlBonus = 0;
    if (activeEgg === 'sneeze-blast') {
      if (eggPhase === 'windup') {
        state.sneezeBlasted = false;
        const w = Math.min(1, 0.35 + eggProgress * 0.65);
        sneezeHeadY = 0.2 * w;
        sneezeHeadX = Math.sin(state.time * 60) * 0.05;
        sneezeTilt = 0.28 * w + Math.sin(state.time * 52) * 0.04;
        sneezeScaleX = 1 + 0.08 * w;
        sneezeScaleY = 1 - 0.08 * w;
      } else if (eggPhase === 'active') {
        const snapWave = Math.sin(Math.min(1, eggProgress * 2.2) * Math.PI);
        const decay = Math.max(0, 1 - eggProgress * 1.15);
        sneezeHeadY = -0.28 * decay;
        sneezeHeadX = 0.28 * decay;
        sneezeTilt = -0.36 * decay;
        sneezeRecoilX = -0.44 * snapWave;
        sneezeRecoilY = 0.54 * snapWave;
        sneezeUncurlBonus = 1.05 * decay;
      }
    } else {
      state.sneezeBlasted = false;
    }

    // Progressive trunk uncurl spring:
    // Calm = 0 (baby pacifier curl), Taunt = 0.24 ("No No No" raised tip wag)
    // Lv.1 = 0.36 (half uncurl gentle puff, no confetti)
    // Lv.2 = 0.72 (~1.7x forward waving trunk)
    // Lv.3 = 1.08 (whipping S-curve firehose blasting hearts/stars)
    // Lv.4 = 1.28 (max firehose + 1-leg recoil balance)
    let levelUncurl = 0;
    if (isTaunt) {
      levelUncurl = 0.24;
    } else if (level === 1) {
      levelUncurl = 0.36;
    } else if (level === 2) {
      levelUncurl = 0.68 + Math.min(0.14, Math.max(0, stretch - 0.25) * 0.35);
    } else if (level === 3) {
      levelUncurl = 1.02 + Math.min(0.16, Math.max(0, stretch - 0.65) * 0.35);
    } else if (level === 4) {
      levelUncurl = 1.28;
    }
    const targetUncurl = Math.min(
      1.3,
      levelUncurl + sneezeUncurlBonus + state.discoBlend * 0.42,
    );
    const acc = (targetUncurl - state.uncurl) * 96 - state.uncurlVel * 7.0;
    state.uncurlVel += acc * dt;
    state.uncurl = Math.max(0, state.uncurl + state.uncurlVel * dt);

    // Dizzy, Disco, Tickle, and Burst 1-Hind-Leg Jet-Blast Recoil Balance!
    const dizzyX = state.dizzyBlend * Math.sin(state.time * 4.2) * 0.42;
    const dizzyY = state.dizzyBlend * Math.sin(state.time * 8.4) * 0.14;
    const dizzyTilt = state.dizzyBlend * Math.sin(state.time * 4.2 + 0.5) * 0.22;

    const discoBeat = state.time * 13.8;
    const discoX = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.36;
    const discoBounce = state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.26;
    const discoTilt = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.16;

    const tickleRot =
      state.tickleBlend * (Math.PI * 0.45 + Math.sin(state.time * 28) * 0.14);
    const tickleOffsetX = state.tickleBlend * (-0.75 + Math.sin(state.time * 22) * 0.12);
    const tickleOffsetY = state.tickleBlend * (0.76 + Math.abs(Math.cos(state.time * 30)) * 0.12);

    // During Lv.4 Burst: jet-blast recoil tips chubby elephant backward onto ONE hind leg wobbling/spinning!
    // Immovable heavy boss in calm, taunt, Lv.1, Lv.2!
    const recoilTilt = state.recoilBlend * (0.4 + Math.sin(state.time * 15) * 0.16);
    const recoilSpinY = state.recoilBlend * Math.sin(state.time * 7.8) * 0.44;
    const recoilShiftX = state.recoilBlend * (-0.36 + Math.sin(state.time * 11) * 0.16);
    const recoilLift =
      state.recoilBlend * (0.2 + Math.abs(Math.sin(state.time * 14)) * 0.14) +
      (level === 3 ? Math.abs(Math.sin(state.time * 9)) * 0.1 : 0);

    const totalLift = recoilLift + state.boopLift + sneezeRecoilY + startleJump + discoBounce;
    const actorPosX =
      recoilShiftX + dizzyX + discoX + sneezeRecoilX + tickleOffsetX + state.dodgeX * 0.22;
    const actorPosY = -1.2 + totalLift + dizzyY + tickleOffsetY;
    const actorRotZ =
      recoilTilt + tickleRot + dizzyTilt + discoTilt + state.dodgeTilt * 0.24;

    if (actorRef.current) {
      actorRef.current.position.set(actorPosX, actorPosY, 0);
      actorRef.current.rotation.set(0, recoilSpinY, actorRotZ);
      actorRef.current.scale.set(state.boopSquishX, state.boopSquishY, 1);
    }

    // Ground shadow stays planted on grass at y = -1.2
    if (shadowRef.current) {
      const alt = Math.max(0, totalLift);
      const sScale = Math.max(0.45, 1 - alt * 0.22) * (1 + (state.boopSquishX - 1) * 0.45);
      shadowRef.current.position.set(actorPosX * 0.65, -1.2, -0.55);
      shadowRef.current.scale.set(1.78 * sScale, 0.24 * sScale, 1);
    }

    // Plump chubby body breathing
    if (bodyRef.current) {
      const breathFreq = state.sleepBlend > 0.4 ? 1.4 : 2.2;
      const breathAmp = state.sleepBlend > 0.4 ? 0.044 : 0.025;
      const breathe = Math.sin(state.time * breathFreq) * breathAmp;
      const puff = isBursting ? 0.06 : stretch * 0.03;
      bodyRef.current.scale.set(
        1 + puff + breathe + (state.squashX - 1) * 0.12,
        1 - breathe + puff * 0.4 + (state.squashY - 1) * 0.1,
        1,
      );
    }

    // 4 Articulated Stubby Legs:
    // Leg 0 (back-left) plants on grass during burst recoil balance while Legs 1, 2, 3 kick helplessly in mid-air!
    for (let i = 0; i < legRefs.current.length; i += 1) {
      const leg = legRefs.current[i];
      if (!leg) {
        continue;
      }
      const tickleKick = state.tickleBlend * Math.sin(state.time * 32 + i * 1.5) * 0.68;
      const discoStep = state.discoBlend * Math.sin(discoBeat + i * Math.PI) * 0.22;
      if (i === 0) {
        // Planted balancing hind leg during burst recoil!
        const plantCounterRot = -state.recoilBlend * 0.34;
        leg.rotation.z = plantCounterRot + tickleKick + discoStep;
      } else {
        // Other 3 legs lifted & kicking frantically in mid-air during burst recoil!
        const airKick = state.recoilBlend * (0.45 + Math.sin(state.time * 26 + i * 2.1) * 0.55);
        leg.rotation.z = airKick + tickleKick + discoStep;
      }
    }

    // Oversized Fan Ears:
    // Calm = compact 0.64; Taunt = ONE dismissive periodic right-ear flap;
    // Lv.1 = slight perk; Lv.2 = brisk flapping; Lv.3 = huge flapping; Lv.4 = high-speed blur!
    const flapSpeed =
      level === 4 ? 34 : level === 3 ? 22 : level === 2 ? 15 : state.discoBlend > 0.3 ? 13.8 : 2.6;
    const flapAmp =
      level === 4
        ? 0.62
        : level === 3
          ? 0.44 + jitter * 0.1
          : level === 2
            ? 0.3
            : level === 1
              ? 0.12
              : state.discoBlend > 0.3
                ? 0.32
                : 0.05;
    const flapWave = Math.sin(state.time * flapSpeed) * flapAmp;
    const calmEarTwitch =
      snap.tier === 'calm' && !activeEgg && Math.sin(state.time * 1.6) > 0.9
        ? Math.sin(state.time * 22) * 0.12
        : 0;
    // Taunt: single dismissive wave on right ear every ~1.3s while left ear stays rock-still
    const tauntEarCycle = (state.time * 0.78) % 1;
    const tauntDismissFlap =
      state.tauntBlend *
      (tauntEarCycle < 0.35 ? Math.sin((tauntEarCycle / 0.35) * Math.PI) * 0.42 : 0);
    const sleepDroop = state.sleepBlend * -0.34;

    const earScale =
      0.64 +
      (level === 1 ? 0.1 : level === 2 ? 0.28 : level === 3 ? 0.46 : level === 4 ? 0.6 : 0) +
      startleJump * 0.18;
    const earBlurVisible = state.recoilBlend > 0.35;

    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = -0.14 - (isTaunt ? 0 : flapWave) - calmEarTwitch - sleepDroop;
      leftEarRef.current.scale.set(-earScale, earScale * (1 + Math.abs(flapWave) * 0.18), 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = 0.14 + (isTaunt ? tauntDismissFlap : flapWave) + sleepDroop;
      rightEarRef.current.scale.set(earScale, earScale * (1 + Math.abs(flapWave + tauntDismissFlap) * 0.18), 1);
    }
    if (leftEarBlurRef.current && rightEarBlurRef.current) {
      leftEarBlurRef.current.visible = earBlurVisible;
      rightEarBlurRef.current.visible = earBlurVisible;
      if (earBlurVisible) {
        const blurRot = Math.cos(state.time * flapSpeed) * 0.48;
        leftEarBlurRef.current.rotation.z = blurRot;
        rightEarBlurRef.current.rotation.z = -blurRot;
      }
    }

    // Big adorable chibi lavender-grey head strictly at local y = 3.20 (world y = 2.0 in calm!)
    const calmBob = Math.sin(state.time * (state.sleepBlend > 0.4 ? 1.4 : 2.2)) * 0.028;
    const calmTilt =
      snap.tier === 'calm' && !activeEgg
        ? Math.sin(state.time * 1.05) * 0.06
        : 0;
    const tauntHeadTilt = state.tauntBlend * (0.1 + Math.sin(state.time * 3.0) * 0.03);
    const headBob = Math.sin(state.time * flapSpeed) * (level === 4 ? 0.06 : 0.012);
    const discoHeadBob = -state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.13;
    const tickleShake = state.tickleBlend * Math.sin(state.time * 32) * 0.16;

    const headX = state.dodgeX * 0.8 + sneezeHeadX;
    const headY =
      3.2 +
      calmBob +
      headBob +
      state.dodgeY * 0.6 +
      sneezeHeadY +
      discoHeadBob -
      state.sleepBlend * 0.06;
    const headRotZ =
      calmTilt +
      tauntHeadTilt +
      state.dodgeTilt * 0.82 +
      sneezeTilt +
      tickleShake -
      state.discoBlend * Math.sin(discoBeat * 0.5) * 0.18 +
      state.sleepBlend * 0.08 +
      state.dizzyBlend * Math.sin(state.time * 4.2 - 0.5) * 0.24 +
      Math.sin(state.time * 8) * (level === 4 ? 0.07 : 0.01);

    if (headRef.current) {
      headRef.current.position.set(headX, headY, 0.18);
      headRef.current.rotation.z = headRotZ;
      headRef.current.scale.set(
        state.squashX * sneezeScaleX,
        state.squashY * sneezeScaleY,
        1,
      );
    }

    // Seamless lavender-grey neck bridge between plump body and head in all poses
    if (neckRef.current) {
      const baseX = 0;
      const baseY = 2.18;
      const topX = headX * 0.88;
      const topY = headY - 0.44;
      const dx = topX - baseX;
      const dy = topY - baseY;
      const dist = Math.hypot(dx, dy);
      neckRef.current.position.set((baseX + topX) * 0.5, (baseY + topY) * 0.5, 0.04);
      neckRef.current.rotation.z = -Math.atan2(dx, Math.max(0.15, dy));
      neckRef.current.scale.set(1, Math.max(0.8, dist + 0.58), 1);
    }

    if (tailRef.current) {
      tailRef.current.rotation.z = -0.3 + Math.sin(state.time * (isBursting ? 20 : 3.5)) * 0.28;
    }

    // Articulated 12-Segment Trunk:
    // - Calm: cute tiny baby-pacifier tight spiral curl
    // - Taunt: curled tip lifts upright & wags briskly left-right like a finger saying "No No No"!
    // - Lv.1: half uncurl gentle puff; Lv.2: forward waving (1.7x); Lv.3/4: whipping S-curve firehose!
    const sinH = Math.sin(headRotZ);
    const cosH = Math.cos(headRotZ);
    const trunkAnchorOffY = -0.32 * state.squashY;
    let curX = headX - sinH * trunkAnchorOffY;
    let curY = headY + cosH * trunkAnchorOffY;

    const u = Math.min(1.3, state.uncurl);
    const totalLen = 0.96 + u * 2.95;
    const segStep = totalLen / TRUNK_SEGMENTS;

    const pacifierBob = (1 - Math.min(1, u)) * Math.sin(state.time * 2.4) * 0.08;
    const baseStartAngle =
      -Math.PI * 0.52 + Math.min(1, u) * (Math.PI * 0.68) + headRotZ * 0.8 + pacifierBob;
    const hoseWhipSpeed = level === 4 ? 20 : level === 3 ? 15 : 8.5;
    const hoseWhipAmp =
      level === 4
        ? 0.62
        : level === 3
          ? 0.48 + jitter * 0.1
          : level === 2
            ? 0.2
            : 0;

    // Brisk "No No No" finger-wag oscillation on the raised tip during taunt!
    const noNoWag = state.tauntBlend * Math.sin(state.time * 14.5) * 0.62;

    let lastAngle = baseStartAngle;

    for (let i = 0; i < TRUNK_SEGMENTS; i += 1) {
      const t = i / (TRUNK_SEGMENTS - 1);
      const curlAmount = Math.max(0, 1 - u * 0.95) * (1 - state.tauntBlend * 0.45);
      const pacifierCoil = curlAmount * (t * t * 3.95);
      const tauntFingerCurve = state.tauntBlend * (t * 2.25 + Math.max(0, t - 0.35) * noNoWag);
      const sFirehose =
        Math.sin(t * Math.PI * 2.2 - state.time * hoseWhipSpeed) * hoseWhipAmp * (0.25 + t * 0.75);
      const trumpetLift = Math.min(1.2, u) * (t * 0.42) * (1 - state.tauntBlend * 0.5);
      const dizzyFlop = state.dizzyBlend * Math.sin(state.time * 5 - t * 3) * 0.35;

      const angle =
        baseStartAngle + pacifierCoil + tauntFingerCurve + trumpetLift + sFirehose + dizzyFlop;
      lastAngle = angle;

      const dx = Math.cos(angle) * segStep;
      const dy = Math.sin(angle) * segStep;
      const midX = curX + dx * 0.5;
      const midY = curY + dy * 0.5;

      const segGroup = trunkSegRefs.current[i];
      if (segGroup) {
        segGroup.position.set(midX, midY, 0.52 + i * 0.014);
        segGroup.rotation.z = angle - Math.PI * 0.5;
        const widthScale =
          (1.06 - t * 0.36) *
          (0.84 + Math.min(0.24, u * 0.2)) *
          (1 + (level === 4 ? Math.sin(state.time * 34 - i) * 0.07 : 0));
        const lenScale = Math.max(0.38, (segStep * 1.52) / 0.54);
        segGroup.scale.set(widthScale, lenScale, 1);
      }

      curX += dx;
      curY += dy;
    }

    // Flared pink-rimmed trunk tip (gentle puff pulse at Lv.1!)
    if (trunkTipRef.current) {
      trunkTipRef.current.position.set(curX, curY, 0.72);
      trunkTipRef.current.rotation.z = lastAngle - Math.PI * 0.5;
      const lv1Puff = level === 1 ? Math.sin(state.time * 12) * 0.14 : 0;
      const flare = 0.85 + u * 0.52 + lv1Puff + (level === 4 ? Math.sin(state.time * 38) * 0.18 : 0);
      trunkTipRef.current.scale.set(flare, 0.88 + u * 0.2, 1);
    }

    // Blast colorful hearts, stars & confetti ONLY at Lv.3 / Lv.4 (and sneeze-blast) — zero confetti in calm/taunt/Lv.1/Lv.2!
    state.blastCooldown -= dt;
    const tipDirX = Math.cos(lastAngle);
    const tipDirY = Math.sin(lastAngle);

    if (activeEgg === 'sneeze-blast' && eggPhase === 'active' && !state.sneezeBlasted) {
      spawnTrunkBlast(curX, curY, tipDirX, tipDirY, 12, 1.45);
      state.sneezeBlasted = true;
    } else if (level === 4 && state.blastCooldown <= 0) {
      spawnTrunkBlast(curX, curY, tipDirX, tipDirY, 5, 1.35);
      state.blastCooldown = 0.07;
    } else if (level === 3 && state.blastCooldown <= 0) {
      spawnTrunkBlast(curX, curY, tipDirX, tipDirY, 2, 1.05);
      state.blastCooldown = 0.12;
    }

    for (let i = 0; i < BLAST_PARTICLE_COUNT; i += 1) {
      const p = state.particles[i];
      const mesh = blastMeshRefs.current[i];
      if (!mesh) {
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
      p.vy -= 8.8 * dt;
      p.vx *= 1 - Math.min(0.8, dt * 1.15);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      const t = p.age / p.life;
      const pop = t < 0.14 ? t / 0.14 : 1 - Math.max(0, (t - 0.65) / 0.35);
      mesh.visible = true;
      mesh.position.set(p.x, p.y, 0.85 + (i % 6) * 0.02);
      mesh.rotation.z = p.rot;
      mesh.scale.setScalar(Math.max(0.001, p.size * pop));
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Ground flat shadow anchored at y = -1.2 */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, -1.2, -0.55]} scale={[1.78, 0.24, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Actor pivoted at feet (local y = 0 -> world y = -1.2, calm head center local y = 3.2 -> world y = 2.0) */}
      <group ref={actorRef} position={[0, -1.2, 0]}>
        {/* Cute Tail */}
        <group ref={tailRef} position={[-1.14, 1.32, -0.26]} rotation={[0, 0, -0.3]}>
          <mesh geometry={geometries.tailStem} position={[0, -0.28, 0]}>
            <meshBasicMaterial color="#9799AA" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.58, 0.02]} scale={[0.13, 0.16, 1]}>
            <meshBasicMaterial color="#76788A" toneMapped={false} />
          </mesh>
        </group>

        {/* Back Stubby Legs (Leg 0 = planted balancing leg during burst recoil!) */}
        <group
          ref={(el) => {
            legRefs.current[0] = el;
          }}
          position={[-0.78, 0.92, -0.26]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#9799AA" toneMapped={false} />
          </mesh>
        </group>
        <group
          ref={(el) => {
            legRefs.current[1] = el;
          }}
          position={[0.78, 0.92, -0.26]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#9799AA" toneMapped={false} />
          </mesh>
        </group>

        {/* Plump Compact Lavender-Grey Body (extends cleanly up behind head) */}
        <group ref={bodyRef} position={[0, 1.62, 0]}>
          <mesh geometry={geometries.body}>
            <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.22, 0.03]} scale={[0.82, 0.68, 1]}>
            <meshBasicMaterial color="#C2C4D1" toneMapped={false} />
          </mesh>
        </group>

        {/* Seamless Chubby Neck Bridge */}
        <mesh ref={neckRef} geometry={geometries.neck} position={[0, 2.48, 0.04]}>
          <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
        </mesh>

        {/* Front Stubby Legs with Cute Toenails */}
        <group
          ref={(el) => {
            legRefs.current[2] = el;
          }}
          position={[-0.58, 0.9, 0.1]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.1, -0.82, 0.03]} scale={[0.075, 0.055, 1]}>
            <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.08, -0.82, 0.03]} scale={[0.075, 0.055, 1]}>
            <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
          </mesh>
        </group>
        <group
          ref={(el) => {
            legRefs.current[3] = el;
          }}
          position={[0.58, 0.9, 0.1]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.08, -0.82, 0.03]} scale={[0.075, 0.055, 1]}>
            <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.1, -0.82, 0.03]} scale={[0.075, 0.055, 1]}>
            <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
          </mesh>
        </group>

        {/* Big Chubby Lavender-Grey Head + Flapping Fan Ears + CartoonFaceRig */}
        <group ref={headRef} position={[0, 3.2, 0.18]}>
          {/* Left Oversized Fan Ear */}
          <group ref={leftEarRef} position={[-0.78, 0.14, -0.14]} scale={[-0.64, 0.64, 1]}>
            <mesh
              ref={leftEarBlurRef}
              geometry={geometries.earOuter}
              position={[0.06, 0.08, -0.05]}
              visible={false}
            >
              <meshBasicMaterial
                color="#D5D7E6"
                transparent
                opacity={0.42}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
            <mesh geometry={geometries.earOuter}>
              <meshBasicMaterial color="#9A9CAE" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0.12, -0.02, 0.02]}>
              <meshBasicMaterial color="#E5A9BC" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>

          {/* Right Oversized Fan Ear */}
          <group ref={rightEarRef} position={[0.78, 0.14, -0.14]} scale={[0.64, 0.64, 1]}>
            <mesh
              ref={rightEarBlurRef}
              geometry={geometries.earOuter}
              position={[0.06, 0.08, -0.05]}
              visible={false}
            >
              <meshBasicMaterial
                color="#D5D7E6"
                transparent
                opacity={0.42}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
            <mesh geometry={geometries.earOuter}>
              <meshBasicMaterial color="#9A9CAE" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0.12, -0.02, 0.02]}>
              <meshBasicMaterial color="#E5A9BC" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>

          {/* Big Rounded Chubby Lavender-Grey Head */}
          <mesh geometry={geometries.head}>
            <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
          </mesh>

          {/* Large Close-Up Cartoon Face */}
          <CartoonFaceRig
            frameRef={frameRef}
            position={[0, 0.16, 0.16]}
            scale={1.34}
            eyeSpread={0.4}
            eyeY={0.18}
            mouthY={-0.38}
            cheekSpread={0.56}
            cheekY={-0.08}
            cheekColor="#E5889E"
          />
        </group>

        {/* Articulated 12-Segment Pacifier -> S-Curve Firehose Trunk */}
        <group>
          {Array.from({ length: TRUNK_SEGMENTS }, (_, idx) => (
            <group
              key={`trunk-seg-${idx}`}
              ref={(el) => {
                trunkSegRefs.current[idx] = el;
              }}
              position={[0, 2.86 - idx * 0.07, 0.52 + idx * 0.014]}
            >
              <mesh geometry={geometries.trunkSeg}>
                <meshBasicMaterial color={idx % 2 === 0 ? '#B2B4C2' : '#AAACBC'} toneMapped={false} />
              </mesh>
              {idx > 0 && idx < TRUNK_SEGMENTS - 1 ? (
                <mesh geometry={geometries.trunkCrease} position={[0, 0, 0.02]}>
                  <meshBasicMaterial color="#9698A9" toneMapped={false} />
                </mesh>
              ) : null}
            </group>
          ))}

          {/* Flared Pink-Rimmed Trunk Tip */}
          <group ref={trunkTipRef} position={[0.3, 2.35, 0.72]}>
            <mesh geometry={geometries.trunkNozzle}>
              <meshBasicMaterial color="#C6C8D6" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[-0.08, 0.05, 0.02]} scale={[0.06, 0.045, 1]}>
              <meshBasicMaterial color="#E5889E" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0.08, 0.05, 0.02]} scale={[0.06, 0.045, 1]}>
              <meshBasicMaterial color="#E5889E" toneMapped={false} />
            </mesh>
          </group>
        </group>

        {/* Pre-allocated Zero-GC Trunk-Tip Hearts & Confetti Blast Pool */}
        <group>
          {Array.from({ length: BLAST_PARTICLE_COUNT }, (_, idx) => {
            const shapeMod = idx % 3;
            const geom =
              shapeMod === 0
                ? geometries.heart
                : shapeMod === 1
                  ? geometries.star
                  : geometries.confettiPill;
            const color = BLAST_COLORS[idx % BLAST_COLORS.length];
            return (
              <mesh
                key={`trunk-blast-${idx}`}
                ref={(el) => {
                  blastMeshRefs.current[idx] = el;
                }}
                geometry={geom}
                visible={false}
              >
                <meshBasicMaterial color={color} toneMapped={false} />
              </mesh>
            );
          })}
        </group>
      </group>
    </group>
  );
}
