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

export type GiraffeActorProps = AnimalActorProps;

const NECK_SEGMENTS = 10;

const NECK_SPOT_CONFIG: readonly { side: number; size: number; yBias: number }[] = [
  { side: 0.24, size: 0.16, yBias: 0.0 },
  { side: -0.22, size: 0.14, yBias: 0.04 },
  { side: 0.25, size: 0.17, yBias: -0.02 },
  { side: -0.24, size: 0.15, yBias: 0.02 },
  { side: 0.22, size: 0.16, yBias: 0.0 },
  { side: -0.23, size: 0.15, yBias: -0.03 },
  { side: 0.24, size: 0.14, yBias: 0.03 },
  { side: -0.2, size: 0.13, yBias: 0.0 },
  { side: 0.21, size: 0.13, yBias: 0.02 },
  { side: -0.18, size: 0.11, yBias: -0.02 },
];

const LEG_BASE_POSITIONS: readonly [number, number, number][] = [
  [-0.72, 0.96, -0.28],
  [0.34, 0.96, -0.28],
  [-0.46, 0.94, 0.08],
  [0.54, 0.94, 0.08],
];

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

function createTeardropEarGeometry(length: number, width: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(-width, length * 0.35, -width * 0.75, length * 0.85, 0, length);
  shape.bezierCurveTo(width * 0.75, length * 0.85, width, length * 0.35, 0, 0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 14);
}

export function GiraffeActor({
  frameRef,
  position = [0, 0, 0],
  scale = 1,
}: GiraffeActorProps): JSX.Element {
  const actorRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyGroupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const snoutGroupRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftOssiconeRef = useRef<THREE.Group>(null);
  const rightOssiconeRef = useRef<THREE.Group>(null);
  const segRefs = useRef<(THREE.Group | null)[]>([]);
  const legRefs = useRef<(THREE.Group | null)[]>([]);

  const springRef = useRef({
    time: 0,
    prevTargetLen: 1.08,
    neckLen: 1.08,
    neckVel: 0,
    sway: 0,
    swayVel: 0,
    ossiconeLag: 0,
    ossiconeVel: 0,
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
    burstBikeBlend: 0,
    tauntBlend: 0,
    wasSleeping: false,
    startleTimer: 0,
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 26);
    const torso = createRoundedRectGeometry(1.94, 1.12, 0.54);
    const leg = createRoundedRectGeometry(0.28, 0.96, 0.13);
    const hoof = createRoundedRectGeometry(0.32, 0.22, 0.08);
    const neckSeg = createRoundedRectGeometry(0.68, 0.88, 0.32);
    const maneTuft = createTeardropEarGeometry(0.28, 0.13);
    const headBase = createRoundedRectGeometry(2.0, 1.82, 0.86);
    const snout = createRoundedRectGeometry(1.32, 0.74, 0.36);
    const ear = createTeardropEarGeometry(0.68, 0.29);
    const earInner = createTeardropEarGeometry(0.42, 0.16);
    const ossiconeStem = createRoundedRectGeometry(0.13, 0.48, 0.06);
    const tailStem = createRoundedRectGeometry(0.11, 0.64, 0.05);
    const tailTuft = createTeardropEarGeometry(0.32, 0.15);

    return {
      circle,
      torso,
      leg,
      hoof,
      neckSeg,
      maneTuft,
      headBase,
      snout,
      ear,
      earInner,
      ossiconeStem,
      tailStem,
      tailTuft,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.torso.dispose();
      geometries.leg.dispose();
      geometries.hoof.dispose();
      geometries.neckSeg.dispose();
      geometries.maneTuft.dispose();
      geometries.headBase.dispose();
      geometries.snout.dispose();
      geometries.ear.dispose();
      geometries.earInner.dispose();
      geometries.ossiconeStem.dispose();
      geometries.tailStem.dispose();
      geometries.tailTuft.dispose();
    };
  }, [geometries]);

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const sp = springRef.current;
    sp.time += dt;

    const stretch = Math.max(0, Math.min(1.25, snap.stretch));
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

    // 4-stage progressive escalation level (0=calm/taunt, 1=perk, 2=medium, 3=S-noodle, 4=burst bicycle)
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
    if (sp.wasSleeping && !isSleeping && (isBursting || snap.tier === 'shout' || activeEgg === 'dodge-poke')) {
      sp.startleTimer = 0.52;
    }
    sp.wasSleeping = isSleeping;
    if (sp.startleTimer > 0) {
      sp.startleTimer = Math.max(0, sp.startleTimer - dt);
    }
    const startleU = sp.startleTimer > 0 ? 1 - sp.startleTimer / 0.52 : 0;
    const startleJump = sp.startleTimer > 0 ? Math.sin(startleU * Math.PI) * 0.95 : 0;

    // Smooth egg & taunt blend weights
    const blendRate = Math.min(1, dt * 11);
    sp.tickleBlend += ((activeEgg === 'tickle-laugh' ? 1 : 0) - sp.tickleBlend) * blendRate;
    sp.discoBlend += ((activeEgg === 'three-finger-disco' ? 1 : 0) - sp.discoBlend) * blendRate;
    sp.sleepBlend += ((isSleeping ? 1 : 0) - sp.sleepBlend) * Math.min(1, dt * 7);
    sp.dizzyBlend += ((activeEgg === 'dizzy-spin' ? 1 : 0) - sp.dizzyBlend) * blendRate;
    sp.burstBikeBlend += ((level === 4 ? 1 : 0) - sp.burstBikeBlend) * Math.min(1, dt * 10);
    sp.tauntBlend += ((isTaunt ? rawTaunt : 0) - sp.tauntBlend) * Math.min(1, dt * 12);

    // Dodge-poke smooth targets
    const dodgeRate = Math.min(1, dt * 22);
    const tgtDodgeX = activeEgg === 'dodge-poke' ? (egg?.dodgeX ?? 0) : 0;
    const tgtDodgeY = activeEgg === 'dodge-poke' ? (egg?.dodgeY ?? 0) : 0;
    const tgtDodgeTilt = activeEgg === 'dodge-poke' ? (egg?.dodgeTilt ?? 0) : 0;
    sp.dodgeX += (tgtDodgeX - sp.dodgeX) * dodgeRate;
    sp.dodgeY += (tgtDodgeY - sp.dodgeY) * dodgeRate;
    sp.dodgeTilt += (tgtDodgeTilt - sp.dodgeTilt) * dodgeRate;

    // Pinch-squash head targets
    const squashRate = Math.min(1, dt * 18);
    const tgtSquashX =
      activeEgg === 'pinch-squash' ? Math.max(0.5, Math.min(1.9, egg?.squashX ?? 1)) : 1;
    const tgtSquashY =
      activeEgg === 'pinch-squash' ? Math.max(0.5, Math.min(1.85, egg?.squashY ?? 1)) : 1;
    sp.squashX += (tgtSquashX - sp.squashX) * squashRate;
    sp.squashY += (tgtSquashY - sp.squashY) * squashRate;

    // Boop-boing pancake windup & rocket launch
    let tgtBoopX = 1;
    let tgtBoopY = 1;
    let tgtBoopLift = 0;
    if (activeEgg === 'boop-boing') {
      if (eggPhase === 'windup') {
        tgtBoopX = egg?.squashX ?? 1.45;
        tgtBoopY = egg?.squashY ?? 0.48;
        tgtBoopLift = 0;
      } else if (eggPhase === 'active') {
        const p = eggProgress;
        if (p < 0.66) {
          const arc = Math.sin((p / 0.66) * Math.PI);
          tgtBoopLift = arc * 2.45;
          tgtBoopX = p < 0.2 ? 0.78 : 1.0 - arc * 0.1;
          tgtBoopY = p < 0.2 ? 1.32 : 1.0 + arc * 0.14;
        } else if (p < 0.88) {
          const bounce = Math.sin(((p - 0.66) / 0.22) * Math.PI);
          tgtBoopLift = bounce * 0.56;
          tgtBoopX = p < 0.72 ? 1.24 : 1.0;
          tgtBoopY = p < 0.72 ? 0.78 : 1.0;
        } else {
          const settle = Math.sin(((p - 0.88) / 0.12) * Math.PI);
          tgtBoopLift = settle * 0.14;
        }
      }
    }
    const boopRate = Math.min(1, dt * 20);
    sp.boopSquishX += (tgtBoopX - sp.boopSquishX) * boopRate;
    sp.boopSquishY += (tgtBoopY - sp.boopSquishY) * boopRate;
    sp.boopLift += (tgtBoopLift - sp.boopLift) * Math.min(1, dt * 26);

    // Sneeze-blast windup & explosive recoil
    let sneezeHeadX = 0;
    let sneezeHeadY = 0;
    let sneezeTilt = 0;
    let sneezeRecoilX = 0;
    let sneezeRecoilY = 0;
    let sneezeScaleX = 1;
    let sneezeScaleY = 1;
    if (activeEgg === 'sneeze-blast') {
      if (eggPhase === 'windup') {
        const w = Math.min(1, 0.35 + eggProgress * 0.65);
        sneezeHeadY = 0.24 * w;
        sneezeHeadX = -0.14 * w + Math.sin(sp.time * 60) * 0.055;
        sneezeTilt = 0.32 * w + Math.sin(sp.time * 54) * 0.05;
        sneezeScaleX = 1 + 0.08 * w;
        sneezeScaleY = 1 - 0.08 * w;
      } else if (eggPhase === 'active') {
        const snapWave = Math.sin(Math.min(1, eggProgress * 2.2) * Math.PI);
        const decay = Math.max(0, 1 - eggProgress * 1.15);
        sneezeHeadY = -0.34 * decay;
        sneezeHeadX = 0.36 * decay;
        sneezeTilt = -0.42 * decay;
        sneezeRecoilX = -0.42 * snapWave;
        sneezeRecoilY = 0.56 * snapWave;
      }
    }

    // Target neck length strictly progressive by escalation level:
    // Taunt / Lv.0 = locked at 1.08u (zero stretch!)
    // Lv.1 = tiny +12% neck perk (~1.21..1.30u)
    // Lv.2 = +42% medium stretch (~1.54..2.35u)
    // Lv.3 = tall wild S-curve rubber noodle (~3.10..4.15u)
    // Lv.4 = max S-noodle (~4.85u)
    const sleepSlump = sp.sleepBlend * -0.14;
    let levelTargetLen = 1.08;
    if (level === 1) {
      levelTargetLen = 1.21 + Math.min(0.14, stretch * 0.45);
    } else if (level === 2) {
      levelTargetLen = 1.54 + Math.min(0.85, Math.max(0, stretch - 0.22) * 1.9);
    } else if (level === 3) {
      levelTargetLen = 3.05 + Math.min(1.15, Math.max(0, stretch - 0.6) * 2.1);
    } else if (level === 4) {
      levelTargetLen = 4.85;
    }
    const targetLen = isTaunt ? 1.08 : levelTargetLen + sleepSlump + startleJump * 0.35;
    const targetDelta = (targetLen - sp.prevTargetLen) / Math.max(0.008, dt);
    sp.prevTargetLen = targetLen;

    const lenStiff = level === 4 ? 115 : 84;
    const lenDamp = level === 4 ? 7.2 : 7.0;
    const lenAcc = (targetLen - sp.neckLen) * lenStiff - sp.neckVel * lenDamp;
    sp.neckVel += lenAcc * dt;
    sp.neckLen = Math.max(0.88, Math.min(5.1, sp.neckLen + sp.neckVel * dt));

    // Lateral rubber-spring sway kicked progressively (none in taunt/Lv.1, gentle in Lv.2, wild in Lv.3/4)
    const swayKick = isTaunt
      ? 0
      : Math.max(-20, Math.min(20, -targetDelta * 0.24)) +
        (level === 4 ? Math.sin(sp.time * 15) * 20 : 0) +
        (level === 3 ? Math.sin(sp.time * 11) * (10 + jitter * 6) : 0) +
        (level === 2 ? Math.sin(sp.time * 6.5) * 3.5 : 0);
    const swayAcc = -sp.sway * 32 - sp.swayVel * 3.6 + swayKick;
    sp.swayVel += swayAcc * dt;
    sp.sway += sp.swayVel * dt;

    // Secondary spring for ossicone bobble
    const ossAcc = (sp.sway * 1.55 - sp.ossiconeLag) * 62 - sp.ossiconeVel * 4.8;
    sp.ossiconeVel += ossAcc * dt;
    sp.ossiconeLag += sp.ossiconeVel * dt;

    // Dizzy figure-8 & Disco 132BPM groove
    const dizzyX = sp.dizzyBlend * Math.sin(sp.time * 4.2) * 0.44;
    const dizzyY = sp.dizzyBlend * Math.sin(sp.time * 8.4) * 0.15;
    const dizzyTilt = sp.dizzyBlend * Math.sin(sp.time * 4.2 + 0.5) * 0.24;

    const discoBeat = sp.time * 13.8;
    const discoX = sp.discoBlend * Math.sin(discoBeat * 0.5) * 0.36;
    const discoBounce = sp.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.26;
    const discoTilt = sp.discoBlend * Math.sin(discoBeat * 0.5) * 0.16;

    // Tickle-laugh sideways rolling on the grass (~82 deg)
    const tickleRot =
      sp.tickleBlend * (Math.PI * 0.45 + Math.sin(sp.time * 28) * 0.15);
    const tickleOffsetX = sp.tickleBlend * (-0.72 + Math.sin(sp.time * 22) * 0.12);
    const tickleOffsetY = sp.tickleBlend * (0.72 + Math.abs(Math.cos(sp.time * 30)) * 0.12);

    // Burst bicycle lift (Lv.4 only; mild bounce at Lv.3, rock-steady in calm/taunt/Lv.1/Lv.2!)
    const bikeLift =
      sp.burstBikeBlend * (0.86 + Math.sin(sp.time * 11) * 0.16) +
      (level === 3 ? Math.abs(Math.sin(sp.time * 10)) * 0.14 : 0);

    const totalLift = bikeLift + sp.boopLift + sneezeRecoilY + startleJump + discoBounce;
    const actorPosX =
      dizzyX + discoX + sneezeRecoilX + tickleOffsetX + sp.dodgeX * 0.22;
    const actorPosY = -1.2 + totalLift + dizzyY + tickleOffsetY;
    const actorRotZ =
      tickleRot +
      dizzyTilt +
      discoTilt +
      sp.dodgeTilt * 0.25 +
      sp.burstBikeBlend * Math.sin(sp.time * 9) * 0.08;

    if (actorRef.current) {
      actorRef.current.position.set(actorPosX, actorPosY, 0);
      actorRef.current.rotation.z = actorRotZ;
      actorRef.current.scale.set(sp.boopSquishX, sp.boopSquishY, 1);
    }

    // Ground shadow stays planted on grass at y = -1.2 and shrinks with altitude
    if (shadowRef.current) {
      const alt = Math.max(0, totalLift);
      const sScale = Math.max(0.42, 1 - alt * 0.24) * (1 + (sp.boopSquishX - 1) * 0.45);
      shadowRef.current.position.set(actorPosX * 0.6, -1.2, -0.55);
      shadowRef.current.scale.set(1.58 * sScale, 0.22 * sScale, 1);
    }

    // Plump torso breathing & squash-stretch
    if (bodyGroupRef.current) {
      const breathFreq = sp.sleepBlend > 0.4 ? 1.4 : 2.4;
      const breathAmp = sp.sleepBlend > 0.4 ? 0.045 : 0.025;
      const breathe = Math.sin(sp.time * breathFreq) * breathAmp;
      const stretchSquash = Math.min(0.14, (sp.neckLen - 1.1) * 0.024);
      bodyGroupRef.current.scale.set(
        1 + stretchSquash * 0.45 - breathe + (sp.squashX - 1) * 0.12,
        1 - stretchSquash * 0.35 + breathe + (sp.squashY - 1) * 0.1,
        1,
      );
    }

    // Swishing tail
    if (tailRef.current) {
      const wagSpeed = level === 4 ? 20 : level === 3 ? 12 : sp.discoBlend > 0.3 ? 13.8 : 3.2;
      const wagAmp = level === 4 ? 0.62 : 0.18 + (level >= 2 ? stretch * 0.24 : 0) + sp.tickleBlend * 0.45;
      tailRef.current.rotation.z = -0.35 + Math.sin(sp.time * wagSpeed) * wagAmp;
    }

    // 4 Articulated Legs:
    // - Lv.4 Burst: frantic cartoon bicycle pedaling in mid-air!
    // - Tickle-laugh: wild legs kicking in air!
    // - Disco/Lv.3: playful prance!
    for (let i = 0; i < legRefs.current.length; i += 1) {
      const leg = legRefs.current[i];
      if (!leg) {
        continue;
      }
      const [bx, by, bz] = LEG_BASE_POSITIONS[i];
      const crankPhase = i * Math.PI * 0.5 + (i >= 2 ? Math.PI * 0.25 : 0);
      const crank = sp.time * 22 + crankPhase;

      const bikeX = sp.burstBikeBlend * Math.cos(crank) * 0.24;
      const bikeY = sp.burstBikeBlend * (0.12 + Math.sin(crank) * 0.22);
      const bikeRot = sp.burstBikeBlend * Math.sin(crank) * 0.72;

      const tickleKick = sp.tickleBlend * Math.sin(sp.time * 34 + i * 1.6) * 0.65;
      const discoPrance = sp.discoBlend * Math.sin(discoBeat + i * Math.PI) * 0.24;
      const shoutPrance =
        level === 3
          ? Math.sin(sp.time * 12 + crankPhase) * 0.14
          : 0;

      leg.position.set(bx + bikeX, by + bikeY, bz);
      leg.rotation.z = bikeRot + tickleKick + discoPrance + shoutPrance;
    }

    // Articulated 10-segment Progressive Neck:
    // Taunt/Lv.0/Lv.1 = steady upright neck; Lv.2 = gentle sway; Lv.3 = wild S-noodle; Lv.4 = max S-noodle!
    let curX = 0.04;
    let curY = 1.6;
    let cumAngle = 0;

    const segStep = sp.neckLen / NECK_SEGMENTS;
    const widthTaper = Math.max(0.72, 1 - (sp.neckLen - 1.1) * 0.045);

    const sWaveSpeed = level === 4 ? 12.8 : level === 3 ? 9.5 : 5.8;
    const sWaveAmp =
      level === 4 ? 0.92 : level === 3 ? 0.68 : level === 2 ? 0.22 : 0;
    const ambientSway = Math.sin(sp.time * 1.5) * (0.04 + sp.sleepBlend * 0.03);
    const tauntNeckLean = sp.tauntBlend * -0.06;
    const dodgeSteer = -sp.dodgeX * 0.78;
    const dizzyFlop = sp.dizzyBlend * Math.sin(sp.time * 4.2 - 0.8) * 0.42;

    for (let i = 0; i < NECK_SEGMENTS; i += 1) {
      const t = (i + 0.5) / NECK_SEGMENTS;
      const sCurve =
        Math.sin(t * Math.PI * 2.15 - sp.time * sWaveSpeed) * sWaveAmp * (0.35 + t * 0.65);
      const springBend = (level >= 2 ? sp.sway * 0.14 : sp.sway * 0.04) * (0.3 + t * 0.85);
      const tickleWiggle = sp.tickleBlend * Math.sin(sp.time * 26 - t * 4.2) * 0.25;
      const discoGroove = sp.discoBlend * Math.sin(discoBeat * 0.5 - t * 2.2) * 0.22;
      const sneezeBend = sneezeTilt * (0.4 + t * 0.6);

      const segAngle =
        ambientSway * t +
        tauntNeckLean * t +
        sCurve +
        springBend +
        dodgeSteer * t +
        dizzyFlop * t +
        tickleWiggle +
        discoGroove +
        sneezeBend;
      cumAngle = segAngle;

      const midX = curX - Math.sin(segAngle) * (segStep * 0.5);
      const midY = curY + Math.cos(segAngle) * (segStep * 0.5);

      const segGroup = segRefs.current[i];
      if (segGroup) {
        segGroup.position.set(midX, midY, -0.02 + i * 0.004);
        segGroup.rotation.z = segAngle;
        const segScaleY = Math.max(0.42, (segStep * 1.56) / 0.88);
        const taper = widthTaper * (1 - t * 0.16);
        segGroup.scale.set(taper, segScaleY, 1);
      }

      curX -= Math.sin(segAngle) * segStep;
      curY += Math.cos(segAngle) * segStep;
    }

    const clampedHeadX = Math.max(-2.1, Math.min(2.1, curX));

    // Big adorable chibi head rides on the top tip of the neck!
    if (headGroupRef.current) {
      const calmBob = Math.sin(sp.time * (sp.sleepBlend > 0.4 ? 1.4 : 2.4)) * 0.028;
      const calmTilt =
        snap.tier === 'calm' && !activeEgg
          ? Math.sin(sp.time * 1.15) * 0.068
          : 0;
      // Taunt: cocky sideways tilt looking down at player!
      const tauntTilt = sp.tauntBlend * (0.24 + Math.sin(sp.time * 3.4) * 0.045);
      const trembleX = isHighRoar ? Math.sin(sp.time * 54) * (0.042 + jitter * 0.03) : 0;
      const trembleY = isHighRoar ? Math.cos(sp.time * 49) * (0.032 + jitter * 0.022) : 0;
      const discoHeadBob = -sp.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.14;
      const tickleHeadShake = sp.tickleBlend * Math.sin(sp.time * 32) * 0.18;

      headGroupRef.current.position.set(
        clampedHeadX + sp.dodgeX * 0.2 + sneezeHeadX + trembleX,
        curY + 0.52 + calmBob + sp.dodgeY * 0.32 + sneezeHeadY + discoHeadBob + trembleY,
        0.22,
      );
      headGroupRef.current.rotation.z =
        cumAngle * 0.52 +
        calmTilt +
        tauntTilt +
        sp.dodgeTilt * 0.72 +
        sneezeTilt * 0.65 +
        tickleHeadShake -
        sp.discoBlend * Math.sin(discoBeat * 0.5) * 0.2 +
        sp.sleepBlend * 0.1 +
        Math.sin(sp.time * 10) * (level === 4 ? 0.12 : 0.015);

      const headPop = 1 + (level === 4 ? 0.1 : level === 3 ? 0.05 : level === 2 ? 0.025 : 0);
      headGroupRef.current.scale.set(
        headPop * sp.squashX * sneezeScaleX,
        headPop * sp.squashY * sneezeScaleY,
        1,
      );
    }

    // Taunt: sassy horizontal grass-chewing snout motion (傲娇斜眼嚼草)!
    if (snoutGroupRef.current) {
      const chewX = sp.tauntBlend * Math.sin(sp.time * 6.8) * 0.11;
      const chewY = sp.tauntBlend * Math.cos(sp.time * 13.6) * 0.035;
      const chewSX = 1 + sp.tauntBlend * Math.sin(sp.time * 6.8) * 0.08;
      const chewSY = 1 - sp.tauntBlend * Math.cos(sp.time * 6.8) * 0.06;
      snoutGroupRef.current.position.set(chewX, chewY, 0);
      snoutGroupRef.current.scale.set(chewSX, chewSY, 1);
    }

    // Ears: lazy cocky asymmetric in taunt -> quick alert flick at Lv.1 -> flapping at Lv.2 -> wild at Lv.3/4!
    const calmTwitch =
      snap.tier === 'calm' && Math.sin(sp.time * 1.7) > 0.92
        ? Math.sin(sp.time * 28) * 0.14
        : 0;
    const lv1Flick = level === 1 ? Math.sin(sp.time * 22) * 0.22 : 0;
    const earFlap =
      level >= 2
        ? Math.sin(sp.time * (level === 4 ? 28 : level === 3 ? 20 : 12)) *
          (level === 4 ? 0.45 : level === 3 ? 0.32 : 0.16)
        : Math.sin(sp.time * 3.2) * 0.05;
    const sleepDroop = sp.sleepBlend * 0.45;
    const startlePerk = startleJump * -0.55;
    const earLift = level >= 2 ? Math.min(0.4, stretch * 0.34) : level === 1 ? 0.18 : 0;

    if (leftEarRef.current) {
      leftEarRef.current.rotation.z =
        0.86 - earLift + earFlap + calmTwitch + lv1Flick + sleepDroop + startlePerk + sp.tauntBlend * 0.24;
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z =
        -0.86 + earLift - earFlap - lv1Flick - sleepDroop - startlePerk + sp.tauntBlend * 0.14;
    }

    // Twin ossicones bobble on secondary spring
    const ossBounce = level === 4 ? Math.sin(sp.time * 22) * 0.24 : 0;
    if (leftOssiconeRef.current) {
      leftOssiconeRef.current.rotation.z = 0.18 + sp.ossiconeLag * 0.42 + ossBounce;
    }
    if (rightOssiconeRef.current) {
      rightOssiconeRef.current.rotation.z = -0.18 + sp.ossiconeLag * 0.42 - ossBounce;
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Ground soft flat shadow ellipse anchored at y = -1.2 */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, -1.2, -0.55]} scale={[1.58, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Actor root pivoted at feet (local y = 0 -> world y = -1.2, calm head center local y = 3.2 -> world y = 2.0) */}
      <group ref={actorRef} position={[0, -1.2, 0]}>
        {/* Back Legs (deeper golden ochre) */}
        <group
          ref={(el) => {
            legRefs.current[0] = el;
          }}
          position={LEG_BASE_POSITIONS[0]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#E2AA20" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.hoof} position={[0, -0.88, 0.02]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>
        <group
          ref={(el) => {
            legRefs.current[1] = el;
          }}
          position={LEG_BASE_POSITIONS[1]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.44, 0]}>
            <meshBasicMaterial color="#E2AA20" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.hoof} position={[0, -0.88, 0.02]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>

        {/* Swishing Tail */}
        <group ref={tailRef} position={[-1.02, 1.32, -0.24]} rotation={[0, 0, -0.35]}>
          <mesh geometry={geometries.tailStem} position={[0, -0.3, 0]}>
            <meshBasicMaterial color="#E2AA20" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.tailTuft} position={[0, -0.62, 0.02]} rotation={[0, 0, Math.PI]}>
            <meshBasicMaterial color="#7A451E" toneMapped={false} />
          </mesh>
        </group>

        {/* Plump Chibi Golden Torso + Cocoa Spots */}
        <group ref={bodyGroupRef} position={[-0.12, 1.18, 0]}>
          <mesh geometry={geometries.torso}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.56, 0.14, 0.04]} scale={[0.24, 0.21, 1]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.08, -0.16, 0.04]} scale={[0.27, 0.22, 1]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.38, 0.14, 0.04]} scale={[0.2, 0.18, 1]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
        </group>

        {/* Front Legs (bright golden yellow) */}
        <group
          ref={(el) => {
            legRefs.current[2] = el;
          }}
          position={LEG_BASE_POSITIONS[2]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.42, 0]}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.hoof} position={[0, -0.86, 0.02]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>
        <group
          ref={(el) => {
            legRefs.current[3] = el;
          }}
          position={LEG_BASE_POSITIONS[3]}
        >
          <mesh geometry={geometries.leg} position={[0, -0.42, 0]}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.hoof} position={[0, -0.86, 0.02]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>

        {/* 10-Segment Articulated S-Curve Rubber-Noodle Neck */}
        <group>
          {NECK_SPOT_CONFIG.map((cfg, idx) => (
            <group
              key={`neck-seg-${idx}`}
              ref={(el) => {
                segRefs.current[idx] = el;
              }}
              position={[0.04, 1.65 + idx * 0.11, -0.02 + idx * 0.004]}
            >
              <mesh
                geometry={geometries.maneTuft}
                position={[-0.36, 0.04, -0.03]}
                rotation={[0, 0, Math.PI * 0.45]}
              >
                <meshBasicMaterial color="#8C5327" toneMapped={false} />
              </mesh>
              <mesh geometry={geometries.neckSeg}>
                <meshBasicMaterial color="#F7C331" toneMapped={false} />
              </mesh>
              <mesh
                geometry={geometries.circle}
                position={[cfg.side, cfg.yBias, 0.03]}
                scale={[cfg.size, cfg.size * 0.85, 1]}
              >
                <meshBasicMaterial color="#8C5327" toneMapped={false} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Big Adorable Chibi Giraffe Head + Ossicones + Ears + CartoonFaceRig */}
        <group ref={headGroupRef} position={[0.04, 3.2, 0.22]}>
          {/* Twin Bouncy Ossicones */}
          <group ref={leftOssiconeRef} position={[-0.36, 0.84, -0.04]} rotation={[0, 0, 0.18]}>
            <mesh geometry={geometries.ossiconeStem} position={[0, 0.2, 0]}>
              <meshBasicMaterial color="#8C5327" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0, 0.48, 0.02]} scale={[0.19, 0.19, 1]}>
              <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
            </mesh>
          </group>
          <group ref={rightOssiconeRef} position={[0.36, 0.84, -0.04]} rotation={[0, 0, -0.18]}>
            <mesh geometry={geometries.ossiconeStem} position={[0, 0.2, 0]}>
              <meshBasicMaterial color="#8C5327" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0, 0.48, 0.02]} scale={[0.19, 0.19, 1]}>
              <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
            </mesh>
          </group>

          {/* Teardrop Ears */}
          <group ref={leftEarRef} position={[-0.86, 0.44, -0.05]} rotation={[0, 0, 0.86]}>
            <mesh geometry={geometries.ear}>
              <meshBasicMaterial color="#F7C331" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0, 0.14, 0.02]}>
              <meshBasicMaterial color="#E2AA20" toneMapped={false} />
            </mesh>
          </group>
          <group ref={rightEarRef} position={[0.86, 0.44, -0.05]} rotation={[0, 0, -0.86]}>
            <mesh geometry={geometries.ear}>
              <meshBasicMaterial color="#F7C331" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0, 0.14, 0.02]}>
              <meshBasicMaterial color="#E2AA20" toneMapped={false} />
            </mesh>
          </group>

          {/* Big Rounded Golden Chibi Head */}
          <mesh geometry={geometries.headBase} position={[0, 0, 0]}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>

          {/* Forehead Cocoa Spot Accents */}
          <mesh geometry={geometries.circle} position={[0.58, 0.62, 0.03]} scale={[0.16, 0.12, 1]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.68, 0.52, 0.03]} scale={[0.11, 0.09, 1]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>

          {/* Warm Cream Snout Patch + Cute Nostrils (chews horizontally in taunt!) */}
          <group ref={snoutGroupRef}>
            <mesh geometry={geometries.snout} position={[0, -0.34, 0.04]}>
              <meshBasicMaterial color="#FCE07A" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[-0.18, -0.1, 0.08]} scale={[0.055, 0.04, 1]}>
              <meshBasicMaterial color="#8C5327" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0.18, -0.1, 0.08]} scale={[0.055, 0.04, 1]}>
              <meshBasicMaterial color="#8C5327" toneMapped={false} />
            </mesh>
          </group>

          {/* Large Close-Up Cartoon Face */}
          <CartoonFaceRig
            frameRef={frameRef}
            position={[0, 0.04, 0.18]}
            scale={1.34}
            eyeSpread={0.36}
            eyeY={0.18}
            mouthY={-0.27}
            cheekSpread={0.48}
            cheekY={-0.04}
            cheekColor="#FF8CA4"
          />
        </group>
      </group>
    </group>
  );
}
