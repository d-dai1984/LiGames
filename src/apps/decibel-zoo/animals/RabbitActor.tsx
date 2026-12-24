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

export type RabbitActorProps = AnimalActorProps;

function createRoundedCapsuleGeometry(
  width: number,
  height: number,
  originAtBottom = false,
): THREE.ShapeGeometry {
  const hw = width * 0.5;
  const r = Math.min(hw, height * 0.5);
  const y0 = originAtBottom ? 0 : -height * 0.5;
  const y1 = originAtBottom ? height : height * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, y0);
  shape.lineTo(hw - r, y0);
  shape.quadraticCurveTo(hw, y0, hw, y0 + r);
  shape.lineTo(hw, y1 - r);
  shape.quadraticCurveTo(hw, y1, hw - r, y1);
  shape.lineTo(-hw + r, y1);
  shape.quadraticCurveTo(-hw, y1, -hw, y1 - r);
  shape.lineTo(-hw, y0 + r);
  shape.quadraticCurveTo(-hw, y0, -hw + r, y0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 16);
}

function createMochiHeadGeometry(): THREE.ShapeGeometry {
  // Ultra-chubby squishy mochi face (~2.12u wide, ~1.84u tall) with soft fuller cheeks
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.92);
  shape.bezierCurveTo(0.86, -0.92, 1.12, -0.48, 1.04, 0.14);
  shape.bezierCurveTo(0.96, 0.76, 0.48, 0.92, 0, 0.92);
  shape.bezierCurveTo(-0.48, 0.92, -0.96, 0.76, -1.04, 0.14);
  shape.bezierCurveTo(-1.12, -0.48, -0.86, -0.92, 0, -0.92);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 24);
}

function createPearBodyGeometry(): THREE.ShapeGeometry {
  // Chubby pear torso reaching generously upward (local y = -1.16..+1.36) so head & body overlap seamlessly!
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.16);
  shape.bezierCurveTo(1.18, -1.16, 1.28, -0.22, 0.92, 0.66);
  shape.bezierCurveTo(0.68, 1.28, 0.42, 1.36, 0, 1.36);
  shape.bezierCurveTo(-0.42, 1.36, -0.68, 1.28, -0.92, 0.66);
  shape.bezierCurveTo(-1.28, -0.22, -1.18, -1.16, 0, -1.16);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 22);
}

function createNoseTriangleGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, 0.065);
  shape.quadraticCurveTo(0, 0.11, 0.14, 0.065);
  shape.quadraticCurveTo(0.17, -0.025, 0, -0.105);
  shape.quadraticCurveTo(-0.17, -0.025, -0.14, 0.065);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 12);
}

export function RabbitActor({
  frameRef,
  position = [0, 0, 0],
  scale = 1,
}: RabbitActorProps): JSX.Element {
  const actorRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const neckRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const noseRef = useRef<THREE.Mesh>(null);
  const buckTeethRef = useRef<THREE.Group>(null);
  const rotorHubRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftFootRef = useRef<THREE.Group>(null);
  const rightFootRef = useRef<THREE.Group>(null);
  const leftPawRef = useRef<THREE.Mesh>(null);
  const rightPawRef = useRef<THREE.Mesh>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const blurRingOuterRef = useRef<THREE.Mesh>(null);
  const blurRingInnerRef = useRef<THREE.Mesh>(null);

  const animRef = useRef({
    time: 0,
    earStretch: 1.02,
    earVel: 0,
    earTilt: 2.38,
    helicopterBlend: 0,
    rotorSpin: 0,
    hoverLift: 0,
    taffyBlend: 0,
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
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 24);
    const body = createPearBodyGeometry();
    const neck = createRoundedCapsuleGeometry(1.12, 1.0, false);
    const head = createMochiHeadGeometry();
    const earOuter = createRoundedCapsuleGeometry(0.58, 1.56, true);
    const earInner = createRoundedCapsuleGeometry(0.34, 1.22, true);
    const paw = createRoundedCapsuleGeometry(0.36, 0.5, false);
    const foot = createRoundedCapsuleGeometry(0.74, 0.4, false);
    const nose = createNoseTriangleGeometry();
    const tooth = createRoundedCapsuleGeometry(0.14, 0.22, false);
    const rotorBlur = new THREE.RingGeometry(1.78, 2.68, 36);
    const rotorBlurInner = new THREE.RingGeometry(0.88, 1.42, 32);

    return {
      circle,
      body,
      neck,
      head,
      earOuter,
      earInner,
      paw,
      foot,
      nose,
      tooth,
      rotorBlur,
      rotorBlurInner,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.neck.dispose();
      geometries.head.dispose();
      geometries.earOuter.dispose();
      geometries.earInner.dispose();
      geometries.paw.dispose();
      geometries.foot.dispose();
      geometries.nose.dispose();
      geometries.tooth.dispose();
      geometries.rotorBlur.dispose();
      geometries.rotorBlurInner.dispose();
    };
  }, [geometries]);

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

    // 4-stage progressive escalation level (0=calm/taunt, 1=half-lift ears, 2=upright 1.7x, 3=taffy+3.1x antenna, 4=helicopter)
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
    const startleJump = state.startleTimer > 0 ? Math.sin(startleU * Math.PI) * 0.98 : 0;

    // Smooth egg & taunt blend states
    const blendRate = Math.min(1, dt * 11);
    state.tickleBlend += ((activeEgg === 'tickle-laugh' ? 1 : 0) - state.tickleBlend) * blendRate;
    state.discoBlend += ((activeEgg === 'three-finger-disco' ? 1 : 0) - state.discoBlend) * blendRate;
    state.sleepBlend += ((isSleeping ? 1 : 0) - state.sleepBlend) * Math.min(1, dt * 7);
    state.dizzyBlend += ((activeEgg === 'dizzy-spin' ? 1 : 0) - state.dizzyBlend) * blendRate;
    state.tauntBlend += ((isTaunt ? rawTaunt : 0) - state.tauntBlend) * Math.min(1, dt * 12);

    // Taffy face stretch ONLY at Lv.3 heavy roar (normal round face in calm, taunt, Lv.1, mild at Lv.2!)
    const tgtTaffy = level === 3 ? 1.0 : level === 2 ? 0.14 : 0;
    state.taffyBlend += (tgtTaffy - state.taffyBlend) * Math.min(1, dt * 14);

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

    // Sneeze-blast windup & recoil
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
        sneezeHeadY = 0.22 * w;
        sneezeHeadX = Math.sin(state.time * 62) * 0.055;
        sneezeTilt = 0.28 * w + Math.sin(state.time * 54) * 0.04;
        sneezeScaleX = 1 + 0.09 * w;
        sneezeScaleY = 1 - 0.08 * w;
      } else if (eggPhase === 'active') {
        const snapWave = Math.sin(Math.min(1, eggProgress * 2.2) * Math.PI);
        const decay = Math.max(0, 1 - eggProgress * 1.15);
        sneezeHeadY = -0.3 * decay;
        sneezeHeadX = 0.28 * decay;
        sneezeTilt = -0.38 * decay;
        sneezeRecoilX = -0.38 * snapWave;
        sneezeRecoilY = 0.58 * snapWave;
      }
    }

    // Spring-driven progressive ear stretch & tilt:
    // Calm / Taunt (Lv.0) = soft long drooping twin-tail ears (1.02x, tilt 2.38 rad)
    // Lv.1 = ears lift halfway (~45 deg -> tilt 0.85 rad, 1.18x) trembling lightly
    // Lv.2 = both ears snap upright (tilt 0.12 rad, 1.72x)
    // Lv.3 = rigid vibrating antenna ears (tilt 0.06 rad, 3.1x!)
    // Lv.4 (Burst) = twin helicopter propeller blades (tilt 1.44 rad, 1.82x) lifting airborne!
    const targetEarStretch =
      level === 4
        ? 1.82
        : level === 3
          ? 3.1
          : level === 2
            ? 1.72
            : level === 1
              ? 1.18
              : 1.02 + startleJump * 0.55;
    const earAcc = (targetEarStretch - state.earStretch) * 98 - state.earVel * 7.6;
    state.earVel += earAcc * dt;
    state.earStretch = Math.max(0.85, state.earStretch + state.earVel * dt);

    const targetHeli = level === 4 ? 1 : 0;
    state.helicopterBlend += (targetHeli - state.helicopterBlend) * Math.min(1, dt * 11);

    const sleepExtraDroop = state.sleepBlend * 0.24;
    const nonBurstTilt =
      startleJump > 0.1
        ? 0.08
        : level === 3
          ? 0.06
          : level === 2
            ? 0.12
            : level === 1
              ? 0.85
              : 2.38 + sleepExtraDroop;
    const boopEarSplay =
      activeEgg === 'boop-boing' && eggPhase === 'windup' ? 1.55 : nonBurstTilt;
    const targetTilt =
      boopEarSplay * (1 - state.helicopterBlend) + 1.44 * state.helicopterBlend;
    state.earTilt += (targetTilt - state.earTilt) * Math.min(1, dt * 13);

    // Helicopter rotor spin & airborne lift (+1.28u at Lv.4; bounce at Lv.3)
    if (state.helicopterBlend > 0.02) {
      state.rotorSpin += dt * (30 * state.helicopterBlend);
    } else {
      state.rotorSpin = state.rotorSpin % (Math.PI * 2);
      state.rotorSpin *= Math.max(0, 1 - dt * 10);
    }

    const targetLift =
      level === 4
        ? 1.28 + Math.sin(state.time * 9.5) * 0.18
        : level === 3
          ? Math.abs(Math.sin(state.time * 13)) * 0.22
          : 0;
    state.hoverLift += (targetLift - state.hoverLift) * Math.min(1, dt * 9.5);

    // Dizzy figure-8, Disco 132BPM groove, Tickle sideways roll
    const dizzyX = state.dizzyBlend * Math.sin(state.time * 4.2) * 0.42;
    const dizzyY = state.dizzyBlend * Math.sin(state.time * 8.4) * 0.15;
    const dizzyTilt = state.dizzyBlend * Math.sin(state.time * 4.2 + 0.5) * 0.24;

    const discoBeat = state.time * 13.8;
    const discoX = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.36;
    const discoBounce = state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.28;
    const discoTilt = state.discoBlend * Math.sin(discoBeat * 0.5) * 0.16;

    const tickleRot =
      state.tickleBlend * (Math.PI * 0.45 + Math.sin(state.time * 28) * 0.15);
    const tickleOffsetX = state.tickleBlend * (-0.7 + Math.sin(state.time * 22) * 0.12);
    const tickleOffsetY = state.tickleBlend * (0.72 + Math.abs(Math.cos(state.time * 30)) * 0.12);

    const hoverSway = isBursting ? Math.sin(state.time * 6.5) * 0.34 : 0;
    const totalLift = state.hoverLift + state.boopLift + sneezeRecoilY + startleJump + discoBounce;
    const actorPosX =
      hoverSway + dizzyX + discoX + sneezeRecoilX + tickleOffsetX + state.dodgeX * 0.24;
    const actorPosY = -1.2 + totalLift + dizzyY + tickleOffsetY;
    const actorRotZ =
      tickleRot +
      dizzyTilt +
      discoTilt +
      state.dodgeTilt * 0.28 +
      (isBursting ? Math.sin(state.time * 6.5) * 0.1 : 0);

    if (actorRef.current) {
      actorRef.current.position.set(actorPosX, actorPosY, 0);
      actorRef.current.rotation.z = actorRotZ;
      actorRef.current.scale.set(state.boopSquishX, state.boopSquishY, 1);
    }

    // Ground shadow stays planted on grass at y = -1.2 and shrinks as bunny takes off!
    if (shadowRef.current) {
      const alt = Math.max(0, totalLift);
      const shadowScale = Math.max(0.38, 1 - alt * 0.26) * (1 + (state.boopSquishX - 1) * 0.45);
      shadowRef.current.position.set(actorPosX * 0.65, -1.2, -0.5);
      shadowRef.current.scale.set(1.48 * shadowScale, 0.22 * shadowScale, 1);
    }

    // Chubby body breathing & squash-stretch
    if (bodyRef.current) {
      const breathFreq = state.sleepBlend > 0.4 ? 1.4 : 2.6;
      const breathAmp = state.sleepBlend > 0.4 ? 0.048 : 0.028;
      const breathe = Math.sin(state.time * breathFreq) * breathAmp;
      const pullStretch = stretch * 0.07;
      bodyRef.current.scale.set(
        1 - breathe - pullStretch * 0.38 + (state.squashX - 1) * 0.14,
        1 + breathe + pullStretch + (state.squashY - 1) * 0.12,
        1,
      );
    }

    // Big adorable mochi head at local y = 3.20 (world y = 2.0 in calm!)
    // On shout: face stretches vertically like taffy (scaleX ~ 0.82, scaleY ~ 1.44)!
    if (headRef.current) {
      const calmBob = Math.sin(state.time * (state.sleepBlend > 0.4 ? 1.4 : 2.6)) * 0.03;
      const calmTilt =
        snap.tier === 'calm' && !activeEgg
          ? Math.sin(state.time * 1.2) * 0.065
          : 0;
      const tauntTilt = state.tauntBlend * (-0.14 + Math.sin(state.time * 3.8) * 0.04);
      const headJitter = isHighRoar ? Math.sin(state.time * 54) * (0.03 + jitter * 0.025) : 0;
      const discoHeadBob = -state.discoBlend * Math.abs(Math.sin(discoBeat)) * 0.14;
      const tickleShake = state.tickleBlend * Math.sin(state.time * 32) * 0.18;

      const taffyScaleX = 1 - state.taffyBlend * 0.19;
      const taffyScaleY = 1 + state.taffyBlend * 0.44;

      const headX = headJitter + state.dodgeX * 0.85 + sneezeHeadX;
      const headY =
        3.2 +
        calmBob +
        (level >= 2 ? stretch * 0.12 : 0) +
        state.taffyBlend * 0.18 +
        state.dodgeY * 0.65 +
        sneezeHeadY +
        discoHeadBob -
        state.sleepBlend * 0.06;

      headRef.current.position.set(headX, headY, 0.16);

      // Seamless plush neck bridge connecting torso top to head bottom in all poses (dodge, shout, taffy, sneeze)
      if (neckRef.current) {
        const baseX = 0;
        const baseY = 2.08;
        const topX = headX * 0.88;
        const topY = headY - 0.42;
        const dx = topX - baseX;
        const dy = topY - baseY;
        const dist = Math.hypot(dx, dy);
        neckRef.current.position.set((baseX + topX) * 0.5, (baseY + topY) * 0.5, 0.04);
        neckRef.current.rotation.z = -Math.atan2(dx, Math.max(0.15, dy));
        neckRef.current.scale.set(1, Math.max(0.75, dist + 0.55), 1);
      }
      headRef.current.rotation.z =
        calmTilt +
        tauntTilt +
        state.dodgeTilt * 0.88 +
        sneezeTilt +
        tickleShake -
        state.discoBlend * Math.sin(discoBeat * 0.5) * 0.2 +
        state.sleepBlend * 0.09 +
        state.dizzyBlend * Math.sin(state.time * 4.2 - 0.5) * 0.25;
      headRef.current.scale.set(
        taffyScaleX * state.squashX * sneezeScaleX,
        taffyScaleY * state.squashY * sneezeScaleY,
        1,
      );
    }

    // Cute calm nose twitch + cheeky taunt nose twitch!
    if (noseRef.current) {
      const calmTwitch = Math.sin(state.time * 2.1) > 0.82 ? Math.sin(state.time * 32) : 0;
      const tauntTwitch = state.tauntBlend * Math.sin(state.time * 26) * 1.15;
      const twitchBurst = calmTwitch + tauntTwitch;
      noseRef.current.position.set(0, -0.08 + twitchBurst * 0.024, 0.14);
      noseRef.current.scale.set(1 + twitchBurst * 0.08, 1 - twitchBurst * 0.06, 1);
    }

    // Chattering buck teeth at Lv.3 heavy roar (calm tiny peek in Lv.0/1/2, hidden in burst/sleep/taunt!)
    if (buckTeethRef.current) {
      const showTeeth = level !== 4 && !isSleeping && state.tauntBlend < 0.35;
      buckTeethRef.current.visible = showTeeth;
      const isChattering = level === 3;
      const chatter = isChattering ? Math.sin(state.time * 58) * 0.068 : 0;
      const teethY = isChattering ? -0.22 + chatter : -0.42;
      const teethZ = isChattering ? 0.24 : 0.19;
      const teethScale = isChattering ? 1.35 : 0.72;
      buckTeethRef.current.position.set(0, teethY, teethZ);
      buckTeethRef.current.scale.set(teethScale, teethScale * (1 + state.taffyBlend * 0.25), 1);
    }

    // Twin long ears:
    // Taunt = left ear lazily drooped while RIGHT ear alone flicks cheekily twice (单耳勾挑挑衅)!
    // Lv.1 = half-lifted trembling; Lv.2 = upright; Lv.3 = rigid 3.1x vibrating antennae; Lv.4 = helicopter!
    if (rotorHubRef.current) {
      rotorHubRef.current.rotation.y = state.rotorSpin;
    }

    const calmEarTwitch =
      snap.tier === 'calm' && !activeEgg && Math.sin(state.time * 1.9) > 0.88
        ? Math.sin(state.time * 24) * 0.14
        : 0;
    const tremble =
      level === 3
        ? Math.sin(state.time * 66) * (0.09 + jitter * 0.08)
        : level === 2
          ? Math.sin(state.time * 42) * 0.05
          : level === 1
            ? Math.sin(state.time * 34) * 0.075
            : Math.sin(state.time * 2.2) * 0.045;

    // Periodic cheeky double-flick on right ear during taunt!
    const flickCycle = (state.time * 0.85) % 1;
    const flickPulse =
      flickCycle < 0.2
        ? Math.sin((flickCycle / 0.2) * Math.PI)
        : flickCycle >= 0.24 && flickCycle < 0.44
          ? Math.sin(((flickCycle - 0.24) / 0.2) * Math.PI)
          : 0;
    const tauntRightFlick = state.tauntBlend * flickPulse * 1.02;
    const tauntLeftDroop = state.tauntBlend * 0.16;

    const discoEarBounce = state.discoBlend * Math.sin(discoBeat) * 0.32;
    const dizzyEarFlop = state.dizzyBlend * Math.sin(state.time * 4.8) * 0.4;
    const earWidthComp = Math.max(0.72, 1 - (state.earStretch - 1) * 0.08);

    if (leftEarRef.current) {
      leftEarRef.current.rotation.z =
        state.earTilt +
        tauntLeftDroop +
        tremble +
        calmEarTwitch +
        discoEarBounce +
        dizzyEarFlop -
        state.dodgeTilt * 0.3;
      leftEarRef.current.scale.set(earWidthComp, state.earStretch, 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z =
        -state.earTilt +
        tauntRightFlick -
        tremble * 1.05 -
        discoEarBounce +
        dizzyEarFlop -
        state.dodgeTilt * 0.3;
      rightEarRef.current.scale.set(earWidthComp, state.earStretch, 1);
    }

    // Helicopter motion-blur swoosh rings above spinning ears
    const showRotorBlur = state.helicopterBlend > 0.32;
    if (blurRingOuterRef.current && blurRingInnerRef.current) {
      blurRingOuterRef.current.visible = showRotorBlur;
      blurRingInnerRef.current.visible = showRotorBlur;
      if (showRotorBlur) {
        blurRingOuterRef.current.rotation.z = state.time * 26;
        blurRingInnerRef.current.rotation.z = -state.time * 34;
        const pulse = 0.88 + state.helicopterBlend * 0.26 + Math.sin(state.time * 32) * 0.07;
        blurRingOuterRef.current.scale.set(pulse, 0.28 * pulse, 1);
        blurRingInnerRef.current.scale.set(pulse, 0.24 * pulse, 1);
      }
    }

    // Front paws: tucked politely in calm, clutching belly in tickle-laugh, disco pumping, wild in burst!
    const pawWave = isBursting
      ? Math.sin(state.time * 24) * 0.56
      : state.discoBlend > 0.2
        ? Math.sin(discoBeat) * 0.75 * state.discoBlend
        : Math.sin(state.time * 3.5) * 0.06 + stretch * 0.3;
    const clutchX = state.tickleBlend * 0.28;
    const clutchRot = state.tickleBlend * -0.75;
    if (leftPawRef.current) {
      leftPawRef.current.position.set(-0.62 + clutchX, 0.34 - state.tickleBlend * 0.14, 0.08);
      leftPawRef.current.rotation.z = 0.35 + pawWave + clutchRot;
    }
    if (rightPawRef.current) {
      rightPawRef.current.position.set(0.62 - clutchX, 0.34 - state.tickleBlend * 0.14, 0.08);
      rightPawRef.current.rotation.z = -0.35 - pawWave - clutchRot;
    }

    // Stubby hind legs kick wildly in mid-air during helicopter burst AND during tickle-laugh!
    const heliKickL = state.helicopterBlend * Math.sin(state.time * 28) * 0.68;
    const heliKickR = state.helicopterBlend * Math.sin(state.time * 28 + Math.PI) * 0.68;
    const heliLiftL = state.helicopterBlend * (0.08 + Math.max(0, Math.cos(state.time * 28)) * 0.18);
    const heliLiftR = state.helicopterBlend * (0.08 + Math.max(0, Math.cos(state.time * 28 + Math.PI)) * 0.18);
    const tickleKickL = state.tickleBlend * Math.sin(state.time * 34) * 0.72;
    const tickleKickR = state.tickleBlend * Math.sin(state.time * 34 + 2.2) * 0.72;

    if (leftFootRef.current) {
      leftFootRef.current.position.set(-0.56, 0.2 + heliLiftL, -0.06);
      leftFootRef.current.rotation.z = 0.08 + heliKickL + tickleKickL;
    }
    if (rightFootRef.current) {
      rightFootRef.current.position.set(0.56, 0.2 + heliLiftR, -0.06);
      rightFootRef.current.rotation.z = -0.08 + heliKickR + tickleKickR;
    }

    if (tailRef.current) {
      const tailWiggle = Math.sin(state.time * (isBursting ? 26 : 5)) * 0.09;
      tailRef.current.position.set(0.96 + tailWiggle, 0.92, -0.26);
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Ground flat shadow anchored at y = -1.2 */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, -1.2, -0.5]} scale={[1.48, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Actor pivoted at feet (local y = 0 -> world y = -1.2, calm head local y = 3.2 -> world y = 2.0) */}
      <group ref={actorRef} position={[0, -1.2, 0]}>
        {/* Fluffy Cotton-Ball Tail */}
        <mesh ref={tailRef} geometry={geometries.circle} position={[0.96, 0.92, -0.26]} scale={[0.38, 0.38, 1]}>
          <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
        </mesh>

        {/* Stubby Hind Feet with Pink Paw Pads touching local y = 0 */}
        <group ref={leftFootRef} position={[-0.56, 0.2, -0.06]}>
          <mesh geometry={geometries.foot}>
            <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.12, 0.0, 0.03]} scale={[0.15, 0.11, 1]}>
            <meshBasicMaterial color="#FF9EB5" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightFootRef} position={[0.56, 0.2, -0.06]}>
          <mesh geometry={geometries.foot}>
            <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.12, 0.0, 0.03]} scale={[0.15, 0.11, 1]}>
            <meshBasicMaterial color="#FF9EB5" toneMapped={false} />
          </mesh>
        </group>

        {/* Plump Compact Creamy-White Chibi Body (extends seamlessly into head) */}
        <group ref={bodyRef} position={[0, 1.38, 0]}>
          <mesh geometry={geometries.body}>
            <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.18, 0.04]} scale={[0.64, 0.72, 1]}>
            <meshBasicMaterial color="#FFF1F5" toneMapped={false} />
          </mesh>
          {/* Little Tucked Front Paws */}
          <mesh
            ref={leftPawRef}
            geometry={geometries.paw}
            position={[-0.62, 0.34, 0.08]}
            rotation={[0, 0, 0.35]}
          >
            <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
          </mesh>
          <mesh
            ref={rightPawRef}
            geometry={geometries.paw}
            position={[0.62, 0.34, 0.08]}
            rotation={[0, 0, -0.35]}
          >
            <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
          </mesh>
        </group>

        {/* Seamless Plush Neck Bridge connecting Torso to Head */}
        <mesh ref={neckRef} geometry={geometries.neck} position={[0, 2.42, 0.04]}>
          <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
        </mesh>

        {/* Big Ultra-Chubby Mochi Head + Twin-Tail Helicopter Ears + Face */}
        <group ref={headRef} position={[0, 3.2, 0.16]}>
          {/* Rotor Hub for Twin Long Ears (spins around Y like helicopter blades in burst!) */}
          <group ref={rotorHubRef} position={[0, 0.76, -0.08]}>
            {/* Left Long Soft Ear */}
            <group ref={leftEarRef} position={[-0.44, 0, 0]} rotation={[0, 0, 2.38]}>
              <mesh geometry={geometries.earOuter}>
                <meshBasicMaterial color="#FFFDF7" side={THREE.DoubleSide} toneMapped={false} />
              </mesh>
              <mesh geometry={geometries.earInner} position={[0, 0.14, 0.025]}>
                <meshBasicMaterial color="#FF9EB5" side={THREE.DoubleSide} toneMapped={false} />
              </mesh>
            </group>

            {/* Right Long Soft Ear */}
            <group ref={rightEarRef} position={[0.44, 0, 0]} rotation={[0, 0, -2.38]}>
              <mesh geometry={geometries.earOuter}>
                <meshBasicMaterial color="#FFFDF7" side={THREE.DoubleSide} toneMapped={false} />
              </mesh>
              <mesh geometry={geometries.earInner} position={[0, 0.14, 0.025]}>
                <meshBasicMaterial color="#FF9EB5" side={THREE.DoubleSide} toneMapped={false} />
              </mesh>
            </group>
          </group>

          {/* Helicopter Motion-Blur Swoosh Rings */}
          <mesh
            ref={blurRingOuterRef}
            geometry={geometries.rotorBlur}
            position={[0, 1.05, 0.06]}
            visible={false}
          >
            <meshBasicMaterial
              color="#FFFFFF"
              transparent
              opacity={0.58}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh
            ref={blurRingInnerRef}
            geometry={geometries.rotorBlurInner}
            position={[0, 1.05, 0.08]}
            visible={false}
          >
            <meshBasicMaterial
              color="#FFD6E2"
              transparent
              opacity={0.65}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          {/* Ultra-Chubby Mochi Face */}
          <mesh geometry={geometries.head}>
            <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
          </mesh>

          {/* Cute Twitching Strawberry Pink Nose */}
          <mesh ref={noseRef} geometry={geometries.nose} position={[0, -0.08, 0.14]}>
            <meshBasicMaterial color="#FF789B" toneMapped={false} />
          </mesh>

          {/* Cute Chattering White Buck Teeth */}
          <group ref={buckTeethRef} position={[0, -0.34, 0.21]}>
            <mesh geometry={geometries.tooth} position={[-0.08, 0, 0]}>
              <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.tooth} position={[0.08, 0, 0]}>
              <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0, 0, 0.01]} scale={[0.016, 0.09, 1]}>
              <meshBasicMaterial color="#E2D3C5" toneMapped={false} />
            </mesh>
          </group>

          {/* Large Close-Up Cartoon Face */}
          <CartoonFaceRig
            frameRef={frameRef}
            position={[0, 0.04, 0.18]}
            scale={1.36}
            eyeSpread={0.39}
            eyeY={0.14}
            mouthY={-0.24}
            cheekSpread={0.54}
            cheekY={-0.08}
            cheekColor="#FF9EB5"
            calmMouthStyle="omega"
          />
        </group>
      </group>
    </group>
  );
}
