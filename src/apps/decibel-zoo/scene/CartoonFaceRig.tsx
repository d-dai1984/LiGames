import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';

export type EasterEggId =
  | 'dodge-poke'
  | 'tickle-laugh'
  | 'pinch-squash'
  | 'dizzy-spin'
  | 'sneeze-blast'
  | 'boop-boing'
  | 'three-finger-disco'
  | 'pat-sleep-bubble';

export type ExpressionTier = 'calm' | 'taunt' | 'talk' | 'shout' | 'burst';

export type EscalationLevel = 0 | 1 | 2 | 3 | 4;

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

export interface FaceRigFrameSnapshot {
  db: number;
  stretch: number;
  jitter: number;
  burstCharge: number;
  isBursting: boolean;
  tier: ExpressionTier;
  tauntIntensity?: number;
  escalationLevel?: EscalationLevel;
  tauntBubbleText?: string | null;
  egg?: AnimalEasterEggFrame;
}

export interface CartoonFaceRigProps {
  frameRef: { current: FaceRigFrameSnapshot };
  position?: [number, number, number];
  scale?: number;
  eyeSpread?: number;
  eyeY?: number;
  mouthY?: number;
  cheekSpread?: number;
  cheekY?: number;
  cheekColor?: string;
  eyeColor?: string;
  mouthInnerColor?: string;
  tongueColor?: string;
  showCheeksInCalm?: boolean;
  mouthScaleMultiplier?: number;
  calmMouthStyle?: 'smile' | 'omega';
  showBuckTeeth?: boolean;
}

const DROPLET_COUNT = 8;
const TEAR_COUNT = 6;
const DIZZY_STAR_COUNT = 3;

interface DropletState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
}

function createStarShape(
  outerRadius: number,
  innerRadius: number,
  points = 5,
): THREE.Shape {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i / total) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return shape;
}

function createSmileShape(width: number, thickness: number): THREE.Shape {
  const shape = new THREE.Shape();
  const half = width * 0.5;
  const sag = width * 0.36;
  shape.moveTo(-half, 0);
  shape.quadraticCurveTo(0, -sag, half, 0);
  shape.quadraticCurveTo(0, -sag - thickness, -half, 0);
  shape.closePath();
  return shape;
}

function createOmegaSmileShape(width: number, thickness: number): THREE.Shape {
  // Cute chibi 'ω' double-arc smile
  const shape = new THREE.Shape();
  const q = width * 0.25;
  const h = width * 0.5;
  const dip = width * 0.26;
  shape.moveTo(-h, 0.02);
  shape.quadraticCurveTo(-q, -dip, 0, 0.01);
  shape.quadraticCurveTo(q, -dip, h, 0.02);
  shape.quadraticCurveTo(q, -dip - thickness, 0, -thickness * 0.72);
  shape.quadraticCurveTo(-q, -dip - thickness, -h, 0.02);
  shape.closePath();
  return shape;
}

function createSmirkShape(width: number, thickness: number): THREE.Shape {
  // Crooked smug taunt smirk rising cheekily on the right
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  shape.moveTo(-hw, -0.03);
  shape.quadraticCurveTo(0, -0.09, hw, 0.09);
  shape.quadraticCurveTo(0, -0.09 - thickness, -hw, -0.03 - thickness * 0.85);
  shape.closePath();
  return shape;
}

function createHalfEyelidShape(radius: number): THREE.Shape {
  // Upper semi-circle lid covering top ~46% of eyeball for deadpan smug side-eye
  const shape = new THREE.Shape();
  const startAngle = -0.08;
  const endAngle = Math.PI + 0.08;
  const steps = 20;
  for (let i = 0; i <= steps; i += 1) {
    const a = startAngle + (i / steps) * (endAngle - startAngle);
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return shape;
}

function createRoundedPillShape(width: number, height: number): THREE.Shape {
  const r = Math.min(width, height) * 0.5;
  const hw = width * 0.5;
  const hh = height * 0.5;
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
  return shape;
}

function createSpiralArcShape(
  innerR: number,
  outerR: number,
  turns = 1.65,
): THREE.Shape {
  const shape = new THREE.Shape();
  const segments = 38;
  const stroke = (outerR - innerR) * 0.23;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = t * Math.PI * 2 * turns;
    const radius = innerR + (outerR - innerR) * t;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  for (let i = segments; i >= 0; i -= 1) {
    const t = i / segments;
    const angle = t * Math.PI * 2 * turns;
    const radius = Math.max(0.01, innerR + (outerR - innerR) * t - stroke);
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createChevronEyeShape(size: number, thickness: number): THREE.Shape {
  // Playful '>' chevron eye (mirror X for '<')
  const shape = new THREE.Shape();
  shape.moveTo(-size, size * 0.68);
  shape.lineTo(size * 0.85, 0);
  shape.lineTo(-size, -size * 0.68);
  shape.lineTo(-size + thickness * 0.9, -size * 0.68 - thickness * 0.42);
  shape.lineTo(size * 0.85 + thickness * 1.15, 0);
  shape.lineTo(-size + thickness * 0.9, size * 0.68 + thickness * 0.42);
  shape.closePath();
  return shape;
}

function createSleepEyeShape(width: number, thickness: number): THREE.Shape {
  // Peaceful closed sleeping curved eyelid '- -'
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const dip = width * 0.28;
  shape.moveTo(-hw, 0.02);
  shape.quadraticCurveTo(0, -dip, hw, 0.02);
  shape.quadraticCurveTo(0, -dip - thickness, -hw, 0.02);
  shape.closePath();
  return shape;
}

function createTeardropShape(length: number, width: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, length * 0.65);
  shape.bezierCurveTo(
    width * 0.9,
    length * 0.1,
    width * 0.85,
    -length * 0.6,
    0,
    -length * 0.6,
  );
  shape.bezierCurveTo(
    -width * 0.85,
    -length * 0.6,
    -width * 0.9,
    length * 0.1,
    0,
    length * 0.65,
  );
  shape.closePath();
  return shape;
}

function createAngerCornerShape(size: number, thickness: number): THREE.Shape {
  // One L-curve quadrant of classic cartoon anger vein '💢' (repeated 4x at 90° rotations)
  const shape = new THREE.Shape();
  const gap = size * 0.28;
  shape.moveTo(gap, size);
  shape.quadraticCurveTo(gap, gap, size, gap);
  shape.lineTo(size, gap + thickness);
  shape.quadraticCurveTo(gap + thickness, gap + thickness, gap + thickness, size);
  shape.closePath();
  return shape;
}

function resolveEscalationLevel(snap: FaceRigFrameSnapshot): EscalationLevel {
  if (snap.isBursting || snap.tier === 'burst') {
    return 4;
  }
  if (snap.escalationLevel !== undefined) {
    return snap.escalationLevel;
  }
  if (snap.tier === 'shout') {
    return snap.stretch >= 0.65 ? 3 : 2;
  }
  if (snap.tier === 'talk') {
    return 1;
  }
  return 0;
}

export function CartoonFaceRig({
  frameRef,
  position = [0, 0, 0.32],
  scale = 1,
  eyeSpread = 0.34,
  eyeY = 0.14,
  mouthY = -0.18,
  cheekSpread = 0.46,
  cheekY = -0.06,
  cheekColor = '#FF8AA8',
  eyeColor = '#3A2313',
  mouthInnerColor = '#4B1D17',
  tongueColor = '#FF6E96',
  showCheeksInCalm = true,
  mouthScaleMultiplier = 1,
  calmMouthStyle = 'smile',
  showBuckTeeth = false,
}: CartoonFaceRigProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const leftEyeGroupRef = useRef<THREE.Group>(null);
  const rightEyeGroupRef = useRef<THREE.Group>(null);

  const leftScleraRef = useRef<THREE.Mesh>(null);
  const rightScleraRef = useRef<THREE.Mesh>(null);
  const leftPupilGroupRef = useRef<THREE.Group>(null);
  const rightPupilGroupRef = useRef<THREE.Group>(null);
  const leftStarGroupRef = useRef<THREE.Group>(null);
  const rightStarGroupRef = useRef<THREE.Group>(null);
  const leftSpiralRef = useRef<THREE.Mesh>(null);
  const rightSpiralRef = useRef<THREE.Mesh>(null);
  const leftChevronRef = useRef<THREE.Mesh>(null);
  const rightChevronRef = useRef<THREE.Mesh>(null);
  const leftSleepRef = useRef<THREE.Mesh>(null);
  const rightSleepRef = useRef<THREE.Mesh>(null);

  // Smug Taunt half-lidded eyes & asymmetric cocked eyebrows
  const leftTauntLidRef = useRef<THREE.Group>(null);
  const rightTauntLidRef = useRef<THREE.Group>(null);
  const leftTauntBrowRef = useRef<THREE.Mesh>(null);
  const rightTauntBrowRef = useRef<THREE.Mesh>(null);
  const tauntSmirkRef = useRef<THREE.Mesh>(null);

  const leftCheekRef = useRef<THREE.Mesh>(null);
  const rightCheekRef = useRef<THREE.Mesh>(null);

  const calmSmileRef = useRef<THREE.Mesh>(null);
  const cheekyTongueRef = useRef<THREE.Group>(null);
  const openMouthGroupRef = useRef<THREE.Group>(null);
  const tongueRef = useRef<THREE.Mesh>(null);
  const toothRef = useRef<THREE.Mesh>(null);
  const buckTeethGroupRef = useRef<THREE.Group>(null);

  // Comedy FX refs
  const angerVeinRef = useRef<THREE.Group>(null);
  const sunglassesRef = useRef<THREE.Group>(null);
  const sleepBubbleRef = useRef<THREE.Group>(null);
  const dizzyHaloRef = useRef<THREE.Group>(null);
  const dizzyStarRefs = useRef<(THREE.Mesh | null)[]>([]);
  const dropletRefs = useRef<(THREE.Mesh | null)[]>([]);
  const tearRefs = useRef<(THREE.Mesh | null)[]>([]);

  const animRef = useRef<{
    time: number;
    blinkTimer: number;
    blinkElapsed: number;
    isBlinking: boolean;
    starSpin: number;
    eyePop: number;
    mouthOpen: number;
    cheekPuff: number;
    shadesSlide: number;
    dropletCooldown: number;
    tearCooldown: number;
    seed: number;
    droplets: DropletState[];
    tears: DropletState[];
  }>({
    time: 0,
    blinkTimer: 2.2,
    blinkElapsed: 0,
    isBlinking: false,
    starSpin: 0,
    eyePop: 0,
    mouthOpen: 0,
    cheekPuff: 0,
    shadesSlide: 0,
    dropletCooldown: 0,
    tearCooldown: 0,
    seed: 13,
    droplets: Array.from({ length: DROPLET_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 0.6,
      size: 1,
    })),
    tears: Array.from({ length: TEAR_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 0.6,
      size: 1,
    })),
  });

  const geometries = useMemo(() => {
    const circleUnit = new THREE.CircleGeometry(1, 28);
    const smile = new THREE.ShapeGeometry(createSmileShape(0.36, 0.056), 14);
    const omegaSmile = new THREE.ShapeGeometry(createOmegaSmileShape(0.4, 0.052), 14);
    const tauntSmirk = new THREE.ShapeGeometry(createSmirkShape(0.38, 0.05), 14);
    const halfLid = new THREE.ShapeGeometry(createHalfEyelidShape(0.185), 16);
    const lidRim = new THREE.ShapeGeometry(createRoundedPillShape(0.37, 0.044), 6);
    const eyebrow = new THREE.ShapeGeometry(createRoundedPillShape(0.28, 0.052), 6);
    const outerStar = new THREE.ShapeGeometry(createStarShape(0.21, 0.095, 5));
    const innerStar = new THREE.ShapeGeometry(createStarShape(0.105, 0.05, 5));
    const spiral = new THREE.ShapeGeometry(createSpiralArcShape(0.036, 0.17, 1.8));
    const tooth = new THREE.ShapeGeometry(createRoundedPillShape(0.14, 0.064), 8);
    const buckTooth = new THREE.ShapeGeometry(createRoundedPillShape(0.088, 0.125), 8);
    const chevron = new THREE.ShapeGeometry(createChevronEyeShape(0.12, 0.038), 4);
    const sleepEye = new THREE.ShapeGeometry(createSleepEyeShape(0.24, 0.044), 12);
    const droplet = new THREE.ShapeGeometry(createTeardropShape(0.14, 0.055), 12);
    const angerCorner = new THREE.ShapeGeometry(createAngerCornerShape(0.135, 0.034), 8);
    const shadesLens = new THREE.ShapeGeometry(createRoundedPillShape(0.36, 0.2), 6);
    const shadesBridge = new THREE.PlaneGeometry(0.18, 0.055);
    const shadesShine = new THREE.PlaneGeometry(0.045, 0.14);
    const cheekyTongue = new THREE.ShapeGeometry(createRoundedPillShape(0.14, 0.21), 10);

    return {
      circleUnit,
      smile,
      omegaSmile,
      tauntSmirk,
      halfLid,
      lidRim,
      eyebrow,
      outerStar,
      innerStar,
      spiral,
      tooth,
      buckTooth,
      chevron,
      sleepEye,
      droplet,
      angerCorner,
      shadesLens,
      shadesBridge,
      shadesShine,
      cheekyTongue,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circleUnit.dispose();
      geometries.smile.dispose();
      geometries.omegaSmile.dispose();
      geometries.tauntSmirk.dispose();
      geometries.halfLid.dispose();
      geometries.lidRim.dispose();
      geometries.eyebrow.dispose();
      geometries.outerStar.dispose();
      geometries.innerStar.dispose();
      geometries.spiral.dispose();
      geometries.tooth.dispose();
      geometries.buckTooth.dispose();
      geometries.chevron.dispose();
      geometries.sleepEye.dispose();
      geometries.droplet.dispose();
      geometries.angerCorner.dispose();
      geometries.shadesLens.dispose();
      geometries.shadesBridge.dispose();
      geometries.shadesShine.dispose();
      geometries.cheekyTongue.dispose();
    };
  }, [geometries]);

  const nextRand = (): number => {
    const st = animRef.current;
    st.seed = (st.seed * 16807) % 2147483647;
    return (st.seed - 1) / 2147483646;
  };

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
    state.time += dt;

    const egg = snap.egg;
    const activeEgg = egg?.activeEgg ?? null;
    const eggPhase = egg?.eggPhase ?? 'idle';

    const level = resolveEscalationLevel(snap);
    const tauntIntensity = snap.tauntIntensity ?? 0;
    const isTaunt =
      !activeEgg &&
      level === 0 &&
      (snap.tier === 'taunt' || tauntIntensity > 0.12);

    const stretch = Math.max(0, Math.min(1.5, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));

    const isDodge = activeEgg === 'dodge-poke';
    const isTickle = activeEgg === 'tickle-laugh';
    const isDizzy = activeEgg === 'dizzy-spin';
    const isDisco = activeEgg === 'three-finger-disco';
    const isSleep = activeEgg === 'pat-sleep-bubble';
    const isSneezeWindup = activeEgg === 'sneeze-blast' && eggPhase === 'windup';
    const isSneezeBlast = activeEgg === 'sneeze-blast' && eggPhase === 'active';
    const isBoopWindup = activeEgg === 'boop-boing' && eggPhase === 'windup';
    const isPinch = activeEgg === 'pinch-squash';

    // Natural calm blinking state machine
    const canBlink = level === 0 && !isTaunt && !activeEgg;
    if (canBlink) {
      if (state.isBlinking) {
        state.blinkElapsed += dt;
        if (state.blinkElapsed >= 0.16) {
          state.isBlinking = false;
          state.blinkElapsed = 0;
          state.blinkTimer = 2.2 + (Math.sin(state.time * 7.3) + 1) * 0.85;
        }
      } else {
        state.blinkTimer -= dt;
        if (state.blinkTimer <= 0) {
          state.isBlinking = true;
          state.blinkElapsed = 0;
        }
      }
    } else {
      state.isBlinking = false;
      state.blinkElapsed = 0;
    }

    const blinkSquash = state.isBlinking
      ? 1 - Math.sin((state.blinkElapsed / 0.16) * Math.PI) * 0.88
      : 1;

    // Crisp 4-stage escalation + Smug Taunt target blending
    const targetEyePop =
      isSleep || isTickle || isSneezeWindup || isBoopWindup
        ? 0
        : isTaunt
          ? 0.62
          : isDizzy || isSneezeBlast
            ? 1.25
            : isPinch
              ? 0.8
              : level === 4
                ? 1.45
                : level === 3
                  ? 1.24
                  : level === 2
                    ? 0.78
                    : level === 1
                      ? 0.24
                      : 0;

    const targetMouthOpen =
      isSleep || isTaunt
        ? 0
        : isDodge
          ? 0.08
          : isTickle
            ? 0.96 + Math.sin(state.time * 28) * 0.15
            : isSneezeWindup
              ? 0.24
              : isSneezeBlast
                ? 1.38
                : isDisco
                  ? 0.45 + Math.abs(Math.sin(state.time * 10)) * 0.25
                  : isPinch
                    ? 0.42
                    : level === 4
                      ? 1.35
                      : level === 3
                        ? 1.05 + stretch * 0.24
                        : level === 2
                          ? 0.62 + stretch * 0.24
                          : level === 1
                            ? 0.28 + stretch * 0.24
                            : 0;

    const targetCheekPuff = isSleep
      ? 0.85
      : isTaunt
        ? 0.52
        : isTickle || isSneezeBlast
          ? 1.32
          : level === 4
            ? 1.48
            : level === 3
              ? 1.24
              : level === 2
                ? 1.02
                : level === 1
                  ? 0.76
                  : showCheeksInCalm
                    ? 0.64
                    : 0;

    const lerpRate = Math.min(1, dt * 16);
    state.eyePop += (targetEyePop - state.eyePop) * lerpRate;
    state.mouthOpen += (targetMouthOpen - state.mouthOpen) * lerpRate;
    state.cheekPuff += (targetCheekPuff - state.cheekPuff) * lerpRate;

    // Whole face micro-tremble strictly gated by escalation level / eggs
    if (rootRef.current) {
      const shakeMag = isSneezeWindup
        ? 0.032
        : isTickle
          ? 0.03
          : level === 4 || isSneezeBlast
            ? 0.048 + jitter * 0.034
            : level === 3
              ? 0.024 + jitter * 0.024
              : level === 2
                ? 0.008 + jitter * 0.01
                : 0;
      const sx = Math.sin(state.time * 58) * shakeMag;
      const sy = Math.cos(state.time * 67) * shakeMag;
      rootRef.current.position.set(position[0] + sx, position[1] + sy, position[2]);
      const facePulse =
        level === 4
          ? 1 + Math.sin(state.time * 28) * 0.055
          : isDisco
            ? 1 + Math.sin(state.time * 14) * 0.04
            : 1;
      rootRef.current.scale.setScalar(scale * facePulse);
    }

    // Eye rendering modes
    const isBurstEyes = level === 4 && !isTickle && !isSleep && !isDizzy && !isDodge;
    const isHeavyShoutEyes =
      (level === 3 || isSneezeBlast) && !isTickle && !isSleep && !isDizzy && !isDodge;
    const isMedShoutEyes = level === 2 && !isTickle && !isSleep && !isDizzy && !isDodge;
    const showLeftChevron = isTickle || isDodge || isSneezeWindup || isBoopWindup;
    const showRightChevron = isTickle || isSneezeWindup || isBoopWindup;
    const showSleepEyes = isSleep;
    const showDizzySpirals = isDizzy;

    const showLeftSclera =
      !showLeftChevron &&
      !showSleepEyes &&
      (isTaunt || showDizzySpirals || state.eyePop > 0.08);
    const showRightSclera =
      !showRightChevron &&
      !showSleepEyes &&
      (isTaunt || showDizzySpirals || state.eyePop > 0.08);

    const leftEye = leftEyeGroupRef.current;
    const rightEye = rightEyeGroupRef.current;
    if (leftEye && rightEye) {
      const bulgeScale = isDizzy
        ? 1.24
        : isBurstEyes
          ? 1.42 + Math.sin(state.time * 34) * 0.09
          : isHeavyShoutEyes
            ? 1.28 + Math.sin(state.time * 42) * 0.08
            : isMedShoutEyes
              ? 1.12
              : level === 1
                ? 1.05
                : isTaunt
                  ? 1.06
                  : 1.0;

      const eyeJitter =
        isHeavyShoutEyes || isBurstEyes || isSneezeWindup
          ? 0.02 + jitter * 0.018
          : isMedShoutEyes
            ? 0.006
            : 0;
      leftEye.position.set(
        -eyeSpread + Math.sin(state.time * 61) * eyeJitter,
        eyeY + Math.cos(state.time * 53) * eyeJitter,
        0,
      );
      rightEye.position.set(
        eyeSpread + Math.cos(state.time * 59) * eyeJitter,
        eyeY + Math.sin(state.time * 65) * eyeJitter,
        0,
      );

      // Unhinged asymmetric eyeball bulge strictly on Lv.3 / Lv.4!
      const asymL = isHeavyShoutEyes || isBurstEyes ? 1.16 : 1.0;
      const asymR = isHeavyShoutEyes || isBurstEyes ? 0.92 : 1.0;
      leftEye.scale.set(bulgeScale * asymL, bulgeScale * asymL * blinkSquash, 1);
      rightEye.scale.set(bulgeScale * asymR, bulgeScale * asymR * blinkSquash, 1);
    }

    if (leftScleraRef.current && rightScleraRef.current) {
      leftScleraRef.current.visible = showLeftSclera;
      rightScleraRef.current.visible = showRightSclera;
      const scleraRadius = isTaunt ? 0.165 : 0.095 + state.eyePop * 0.105;
      leftScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.06, 1);
      rightScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.06, 1);
    }

    // Pupils: kawaii 1.45x in calm -> smug side-eye in taunt -> curious widened in Lv.1 -> wide sclera Lv.2 -> cross-eyed Lv.3
    const showLeftPupil = !showLeftChevron && !showSleepEyes && !showDizzySpirals && !isBurstEyes;
    const showRightPupil = !showRightChevron && !showSleepEyes && !showDizzySpirals && !isBurstEyes;

    if (leftPupilGroupRef.current && rightPupilGroupRef.current) {
      leftPupilGroupRef.current.visible = showLeftPupil;
      rightPupilGroupRef.current.visible = showRightPupil;

      const pupilScale = isHeavyShoutEyes
        ? 0.56
        : isTaunt
          ? 0.88
          : isMedShoutEyes || isPinch
            ? 0.92
            : level === 1
              ? 1.24
              : 1.45;

      if (isTaunt) {
        // Smug sideways glancing deadpan pupils!
        const sideGlance = 0.052 + Math.sin(state.time * 2.2) * 0.015;
        leftPupilGroupRef.current.position.set(sideGlance, -0.022, 0.025);
        rightPupilGroupRef.current.position.set(sideGlance, -0.022, 0.025);
      } else {
        const dartX = isHeavyShoutEyes
          ? Math.sin(state.time * 49) * 0.046
          : isDodge
            ? 0.032
            : isMedShoutEyes
              ? Math.sin(state.time * 9) * 0.022
              : 0;
        const dartY = isHeavyShoutEyes
          ? Math.cos(state.time * 53) * 0.04
          : isMedShoutEyes
            ? Math.abs(Math.sin(state.time * 7)) * 0.016
            : 0;
        const goofyOffset = isHeavyShoutEyes ? 0.036 : 0;
        leftPupilGroupRef.current.position.set(dartX + goofyOffset, dartY + goofyOffset * 0.55, 0.025);
        rightPupilGroupRef.current.position.set(
          -dartX - goofyOffset * 0.8,
          -dartY - goofyOffset * 0.25,
          0.025,
        );
      }

      leftPupilGroupRef.current.scale.setScalar(pupilScale);
      rightPupilGroupRef.current.scale.setScalar(pupilScale);
    }

    // Half-drooped smug upper eyelids + asymmetric cocked eyebrows ('🤨/😒') during taunt!
    if (leftTauntLidRef.current && rightTauntLidRef.current) {
      leftTauntLidRef.current.visible = isTaunt;
      rightTauntLidRef.current.visible = isTaunt;
      if (isTaunt) {
        const lidDrop = 0.008 + Math.sin(state.time * 3.4) * 0.008;
        leftTauntLidRef.current.position.set(0, lidDrop, 0.042);
        rightTauntLidRef.current.position.set(0, lidDrop - 0.012, 0.042);
      }
    }
    if (leftTauntBrowRef.current && rightTauntBrowRef.current) {
      leftTauntBrowRef.current.visible = isTaunt;
      rightTauntBrowRef.current.visible = isTaunt;
      if (isTaunt) {
        // Left brow arched super high skeptically, right brow flat & unimpressed!
        const archPulse = Math.sin(state.time * 5.2) * 0.025;
        leftTauntBrowRef.current.position.set(-eyeSpread, eyeY + 0.25 + archPulse, 0.055);
        leftTauntBrowRef.current.rotation.z = 0.34 + archPulse * 1.4;
        rightTauntBrowRef.current.position.set(eyeSpread, eyeY + 0.165, 0.055);
        rightTauntBrowRef.current.rotation.z = -0.1;
      }
    }

    // Burst spinning golden stars (Lv.4)
    if (leftStarGroupRef.current && rightStarGroupRef.current) {
      leftStarGroupRef.current.visible = isBurstEyes;
      rightStarGroupRef.current.visible = isBurstEyes;
      if (isBurstEyes) {
        state.starSpin += dt * 12;
        leftStarGroupRef.current.rotation.z = state.starSpin;
        rightStarGroupRef.current.rotation.z = -state.starSpin;
        const starPulse = 1 + Math.sin(state.time * 26) * 0.14;
        leftStarGroupRef.current.scale.setScalar(starPulse);
        rightStarGroupRef.current.scale.setScalar(starPulse);
      }
    }

    // Dizzy spinning '@ @' spirals
    if (leftSpiralRef.current && rightSpiralRef.current) {
      leftSpiralRef.current.visible = showDizzySpirals;
      rightSpiralRef.current.visible = showDizzySpirals;
      if (showDizzySpirals) {
        leftSpiralRef.current.rotation.z = state.time * 9.5;
        rightSpiralRef.current.rotation.z = -state.time * 9.5;
      }
    }

    // Chevron '> <' eyes
    if (leftChevronRef.current && rightChevronRef.current) {
      leftChevronRef.current.visible = showLeftChevron;
      rightChevronRef.current.visible = showRightChevron;
      const chevPulse = isTickle ? 1 + Math.sin(state.time * 28) * 0.12 : 1.05;
      leftChevronRef.current.scale.set(chevPulse, chevPulse, 1);
      rightChevronRef.current.scale.set(-chevPulse, chevPulse, 1);
    }

    // Peaceful closed sleeping eyes '- -'
    if (leftSleepRef.current && rightSleepRef.current) {
      leftSleepRef.current.visible = showSleepEyes;
      rightSleepRef.current.visible = showSleepEyes;
    }

    // Rosy puffed cheeks
    if (leftCheekRef.current && rightCheekRef.current) {
      const visible = state.cheekPuff > 0.04;
      leftCheekRef.current.visible = visible;
      rightCheekRef.current.visible = visible;
      const puffW =
        0.125 *
        state.cheekPuff *
        (1 + Math.sin(state.time * 24) * (level >= 3 || isTickle ? 0.1 : 0));
      const puffH = 0.088 * state.cheekPuff;
      leftCheekRef.current.scale.set(puffW, puffH, 1);
      rightCheekRef.current.scale.set(puffW, puffH, 1);
    }

    // Mouth: calm smile/omega -> smug crooked smirk + wiggling tongue (taunt) -> Lv.1 small 'o' -> Lv.2 medium -> Lv.3/4 giant scream
    const isCalmMouth = !isTaunt && state.mouthOpen < 0.14;
    if (calmSmileRef.current) {
      calmSmileRef.current.visible = isCalmMouth;
      const gentleSmile = 1 + Math.sin(state.time * 2.5) * 0.04;
      calmSmileRef.current.scale.set(gentleSmile, gentleSmile, 1);
    }

    if (tauntSmirkRef.current) {
      tauntSmirkRef.current.visible = isTaunt;
      if (isTaunt) {
        tauntSmirkRef.current.rotation.z = Math.sin(state.time * 4.2) * 0.05;
      }
    }

    // Playful sticking-out pink tongue during BOTH dodge-poke AND smug taunt ('😛 略略略')!
    if (cheekyTongueRef.current) {
      const showTongue = isDodge || isTaunt;
      cheekyTongueRef.current.visible = showTongue;
      if (showTongue) {
        const wagFreq = isTaunt ? 16 : 18;
        const wagAmp = isTaunt ? 0.28 : 0.16;
        cheekyTongueRef.current.position.set(
          isTaunt ? 0.08 : 0.12,
          mouthY - 0.05,
          0.032,
        );
        cheekyTongueRef.current.rotation.z = -0.26 + Math.sin(state.time * wagFreq) * wagAmp;
      }
    }

    if (openMouthGroupRef.current) {
      openMouthGroupRef.current.visible = !isCalmMouth && !isTaunt;
      if (!isCalmMouth && !isTaunt) {
        const wobble =
          level >= 3 || isSneezeBlast
            ? 1 + Math.sin(state.time * 38) * 0.1
            : level === 2
              ? 1 + Math.sin(state.time * 18) * 0.05
              : 1 + Math.sin(state.time * 12) * 0.03;
        // Scale open mouth cleanly by escalation level (small cute 'o' at Lv.1, medium at Lv.2, huge at Lv.3/4)
        const mult = level === 1 ? Math.min(1.05, mouthScaleMultiplier) : mouthScaleMultiplier;
        const openX = (0.095 + state.mouthOpen * 0.16) * mult * wobble;
        const openY = (0.09 + state.mouthOpen * 0.23) * mult * (2 - wobble);
        openMouthGroupRef.current.scale.set(openX, openY, 1);
      }
    }

    if (tongueRef.current) {
      tongueRef.current.visible = state.mouthOpen > 0.42;
      const tongueWag =
        level >= 3 || isSneezeBlast ? Math.sin(state.time * 34) * 0.15 : 0;
      tongueRef.current.position.set(tongueWag, -0.44, 0.02);
    }

    if (toothRef.current) {
      toothRef.current.visible = !showBuckTeeth && (level >= 3 || isSneezeBlast);
    }

    if (buckTeethGroupRef.current) {
      buckTeethGroupRef.current.visible =
        showBuckTeeth && !isTaunt && (isCalmMouth || level >= 1 || isSneezeBlast);
      if (showBuckTeeth && !isTaunt) {
        if (isCalmMouth) {
          buckTeethGroupRef.current.position.set(0, mouthY - 0.03, 0.015);
          buckTeethGroupRef.current.scale.setScalar(1.0);
        } else {
          const mult = level === 1 ? Math.min(1.05, mouthScaleMultiplier) : mouthScaleMultiplier;
          const topY = mouthY - 0.03 + (0.09 + state.mouthOpen * 0.23) * mult * 0.62;
          buckTeethGroupRef.current.position.set(
            Math.sin(state.time * 52) * (level >= 2 ? 0.012 : 0.005),
            topY,
            0.045,
          );
          const teethScale = 0.96 + state.mouthOpen * 0.42;
          buckTeethGroupRef.current.scale.setScalar(teethScale);
        }
      }
    }

    // Pulsing red cartoon anger vein '💢' STRICTLY on Lv.3 / Lv.4 (NEVER on Lv.1 or Lv.2!)
    if (angerVeinRef.current) {
      const showAnger = level >= 3 && !isSleep && !isTickle && !isDisco;
      angerVeinRef.current.visible = showAnger;
      if (showAnger) {
        const pulse = 0.88 + Math.sin(state.time * 24) * 0.24;
        angerVeinRef.current.scale.setScalar(pulse);
        angerVeinRef.current.rotation.z = 0.22 + Math.sin(state.time * 18) * 0.08;
      }
    }

    // Sleek flat black pixel sunglasses sliding over eyes during three-finger-disco!
    const targetShades = isDisco ? 1 : 0;
    state.shadesSlide += (targetShades - state.shadesSlide) * Math.min(1, dt * 14);
    if (sunglassesRef.current) {
      sunglassesRef.current.visible = state.shadesSlide > 0.03;
      if (sunglassesRef.current.visible) {
        const slideOffset = (1 - state.shadesSlide) * 0.65;
        const grooveTilt = Math.sin(state.time * 12) * 0.08;
        sunglassesRef.current.position.set(0, eyeY + slideOffset, 0.09);
        sunglassesRef.current.rotation.z = grooveTilt;
      }
    }

    // Translucent sky-blue snot bubble inflating/deflating at the nose during pat-sleep-bubble!
    if (sleepBubbleRef.current) {
      sleepBubbleRef.current.visible = isSleep;
      if (isSleep) {
        const breath = 0.65 + (Math.sin(state.time * 2.4) * 0.5 + 0.5) * 0.72;
        sleepBubbleRef.current.position.set(0.14, mouthY + 0.14, 0.09);
        sleepBubbleRef.current.scale.set(breath, breath * 0.94, 1);
      }
    }

    // Orbiting golden dizzy stars above head during dizzy-spin!
    if (dizzyHaloRef.current) {
      dizzyHaloRef.current.visible = isDizzy;
      if (isDizzy) {
        for (let i = 0; i < DIZZY_STAR_COUNT; i += 1) {
          const star = dizzyStarRefs.current[i];
          if (!star) {
            continue;
          }
          const a = state.time * 4.8 + (i / DIZZY_STAR_COUNT) * Math.PI * 2;
          star.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.14, Math.sin(a) * 0.05);
          star.rotation.z = state.time * 6;
          const depthScale = 0.78 + (Math.sin(a) + 1) * 0.22;
          star.scale.setScalar(depthScale);
        }
      }
    }

    // Flying cartoon sweat / saliva droplets STRICTLY on Lv.3 / Lv.4 / sneeze blast (NEVER Lv.1/Lv.2!)
    state.dropletCooldown -= dt;
    const emitDroplets = level >= 3 || isSneezeBlast;
    if (emitDroplets && state.dropletCooldown <= 0) {
      for (let i = 0; i < DROPLET_COUNT; i += 1) {
        const d = state.droplets[i];
        if (!d.active) {
          const side = nextRand() > 0.5 ? 1 : -1;
          const angle = side > 0 ? -0.45 + nextRand() * 1.15 : Math.PI - 0.7 + nextRand() * 1.15;
          const speed = 1.6 + nextRand() * 2.0;
          d.active = true;
          d.x = side * (eyeSpread * 0.95);
          d.y = mouthY + nextRand() * 0.35;
          d.vx = Math.cos(angle) * speed;
          d.vy = Math.sin(angle) * speed + 0.5;
          d.age = 0;
          d.life = 0.42 + nextRand() * 0.24;
          d.size = 0.75 + nextRand() * 0.55;
          break;
        }
      }
      state.dropletCooldown = level === 4 || isSneezeBlast ? 0.075 : 0.14;
    }

    for (let i = 0; i < DROPLET_COUNT; i += 1) {
      const d = state.droplets[i];
      const mesh = dropletRefs.current[i];
      if (!mesh) {
        continue;
      }
      if (!d.active) {
        mesh.visible = false;
        continue;
      }
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        mesh.visible = false;
        continue;
      }
      d.vy -= 4.2 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const t = d.age / d.life;
      const sc = d.size * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      mesh.visible = true;
      mesh.position.set(d.x, d.y, 0.08);
      mesh.rotation.z = Math.atan2(d.vy, d.vx) - Math.PI * 0.5;
      mesh.scale.setScalar(Math.max(0.01, sc));
    }

    // Bouncing blue laughing teardrops during tickle-laugh!
    state.tearCooldown -= dt;
    if (isTickle && state.tearCooldown <= 0) {
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < TEAR_COUNT; i += 1) {
          const tear = state.tears[i];
          if (!tear.active) {
            tear.active = true;
            tear.x = side * (eyeSpread + 0.14);
            tear.y = eyeY - 0.02;
            tear.vx = side * (1.25 + nextRand() * 0.85);
            tear.vy = 0.95 + nextRand() * 0.7;
            tear.age = 0;
            tear.life = 0.52 + nextRand() * 0.22;
            tear.size = 0.9 + nextRand() * 0.45;
            break;
          }
        }
      }
      state.tearCooldown = 0.16;
    }

    for (let i = 0; i < TEAR_COUNT; i += 1) {
      const tear = state.tears[i];
      const mesh = tearRefs.current[i];
      if (!mesh) {
        continue;
      }
      if (!tear.active) {
        mesh.visible = false;
        continue;
      }
      tear.age += dt;
      if (tear.age >= tear.life) {
        tear.active = false;
        mesh.visible = false;
        continue;
      }
      tear.vy -= 5.0 * dt;
      tear.x += tear.vx * dt;
      tear.y += tear.vy * dt;
      const t = tear.age / tear.life;
      const sc = tear.size * (1 - t * 0.7);
      mesh.visible = true;
      mesh.position.set(tear.x, tear.y, 0.085);
      mesh.rotation.z = Math.atan2(tear.vy, tear.vx) - Math.PI * 0.5;
      mesh.scale.setScalar(Math.max(0.01, sc));
    }
  });

  return (
    <group ref={rootRef} position={position} scale={scale}>
      {/* Left Eye */}
      <group ref={leftEyeGroupRef} position={[-eyeSpread, eyeY, 0]}>
        <mesh ref={leftScleraRef} geometry={geometries.circleUnit} position={[0, 0, 0.01]} visible={false}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        {/* Kawaii 2-sparkle dark chocolate eye */}
        <group ref={leftPupilGroupRef} position={[0, 0, 0.025]}>
          <mesh geometry={geometries.circleUnit} scale={[0.076, 0.082, 1]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[-0.026, 0.03, 0.014]} scale={[0.027, 0.027, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[0.024, -0.026, 0.014]} scale={[0.013, 0.013, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
        {/* Half-drooped smug upper eyelid (taunt!) */}
        <group ref={leftTauntLidRef} position={[0, 0.01, 0.042]} visible={false}>
          <mesh geometry={geometries.halfLid}>
            <meshBasicMaterial color="#C9A88C" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.lidRim} position={[0, -0.008, 0.006]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
        </group>
        {/* Burst spinning star */}
        <group ref={leftStarGroupRef} position={[0, 0, 0.03]} visible={false}>
          <mesh geometry={geometries.spiral} position={[0, 0, -0.005]}>
            <meshBasicMaterial color="#FF9B26" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.outerStar} position={[0, 0, 0.006]}>
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.innerStar} position={[0, 0, 0.014]}>
            <meshBasicMaterial color="#FFF6B3" toneMapped={false} />
          </mesh>
        </group>
        {/* Dizzy spiral '@' */}
        <mesh ref={leftSpiralRef} geometry={geometries.spiral} position={[0, 0, 0.032]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
        {/* Chevron '>' eye */}
        <mesh ref={leftChevronRef} geometry={geometries.chevron} position={[0, 0, 0.034]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
        {/* Sleep closed '-' eye */}
        <mesh ref={leftSleepRef} geometry={geometries.sleepEye} position={[0, 0, 0.034]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
      </group>

      {/* Right Eye */}
      <group ref={rightEyeGroupRef} position={[eyeSpread, eyeY, 0]}>
        <mesh ref={rightScleraRef} geometry={geometries.circleUnit} position={[0, 0, 0.01]} visible={false}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        {/* Kawaii 2-sparkle dark chocolate eye */}
        <group ref={rightPupilGroupRef} position={[0, 0, 0.025]}>
          <mesh geometry={geometries.circleUnit} scale={[0.076, 0.082, 1]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[-0.026, 0.03, 0.014]} scale={[0.027, 0.027, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[0.024, -0.026, 0.014]} scale={[0.013, 0.013, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
        {/* Half-drooped smug upper eyelid (taunt!) */}
        <group ref={rightTauntLidRef} position={[0, 0.0, 0.042]} visible={false}>
          <mesh geometry={geometries.halfLid}>
            <meshBasicMaterial color="#C9A88C" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.lidRim} position={[0, -0.008, 0.006]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
        </group>
        {/* Burst spinning star */}
        <group ref={rightStarGroupRef} position={[0, 0, 0.03]} visible={false}>
          <mesh geometry={geometries.spiral} position={[0, 0, -0.005]}>
            <meshBasicMaterial color="#FF9B26" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.outerStar} position={[0, 0, 0.006]}>
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.innerStar} position={[0, 0, 0.014]}>
            <meshBasicMaterial color="#FFF6B3" toneMapped={false} />
          </mesh>
        </group>
        {/* Dizzy spiral '@' */}
        <mesh ref={rightSpiralRef} geometry={geometries.spiral} position={[0, 0, 0.032]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
        {/* Chevron '<' eye */}
        <mesh ref={rightChevronRef} geometry={geometries.chevron} position={[0, 0, 0.034]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
        {/* Sleep closed '-' eye */}
        <mesh ref={rightSleepRef} geometry={geometries.sleepEye} position={[0, 0, 0.034]} visible={false}>
          <meshBasicMaterial color={eyeColor} toneMapped={false} />
        </mesh>
      </group>

      {/* Asymmetric Cocked Smug Eyebrows ('🤨/😒' during taunt!) */}
      <mesh
        ref={leftTauntBrowRef}
        geometry={geometries.eyebrow}
        position={[-eyeSpread, eyeY + 0.25, 0.055]}
        rotation={[0, 0, 0.34]}
        visible={false}
      >
        <meshBasicMaterial color={eyeColor} toneMapped={false} />
      </mesh>
      <mesh
        ref={rightTauntBrowRef}
        geometry={geometries.eyebrow}
        position={[eyeSpread, eyeY + 0.165, 0.055]}
        rotation={[0, 0, -0.1]}
        visible={false}
      >
        <meshBasicMaterial color={eyeColor} toneMapped={false} />
      </mesh>

      {/* Rosy Cheeks */}
      <mesh ref={leftCheekRef} geometry={geometries.circleUnit} position={[-cheekSpread, cheekY, 0.005]}>
        <meshBasicMaterial color={cheekColor} toneMapped={false} />
      </mesh>
      <mesh ref={rightCheekRef} geometry={geometries.circleUnit} position={[cheekSpread, cheekY, 0.005]}>
        <meshBasicMaterial color={cheekColor} toneMapped={false} />
      </mesh>

      {/* Calm Smile / Omega Mouth */}
      <mesh
        ref={calmSmileRef}
        geometry={calmMouthStyle === 'omega' ? geometries.omegaSmile : geometries.smile}
        position={[0, mouthY + 0.03, 0.022]}
      >
        <meshBasicMaterial color={eyeColor} toneMapped={false} />
      </mesh>

      {/* Crooked Smug Taunt Smirk */}
      <mesh
        ref={tauntSmirkRef}
        geometry={geometries.tauntSmirk}
        position={[0, mouthY + 0.02, 0.026]}
        visible={false}
      >
        <meshBasicMaterial color={eyeColor} toneMapped={false} />
      </mesh>

      {/* Cheeky Side Pink Tongue (dodge-poke & smug taunt!) */}
      <group ref={cheekyTongueRef} position={[0.12, mouthY - 0.04, 0.032]} visible={false}>
        <mesh geometry={geometries.cheekyTongue}>
          <meshBasicMaterial color={tongueColor} toneMapped={false} />
        </mesh>
      </group>

      {/* Dynamic Open / Screaming O-Mouth */}
      <group ref={openMouthGroupRef} position={[0, mouthY - 0.03, 0.02]} visible={false}>
        <mesh geometry={geometries.circleUnit}>
          <meshBasicMaterial color={mouthInnerColor} toneMapped={false} />
        </mesh>
        <mesh
          ref={tongueRef}
          geometry={geometries.circleUnit}
          position={[0, -0.44, 0.02]}
          scale={[0.68, 0.45, 1]}
        >
          <meshBasicMaterial color={tongueColor} toneMapped={false} />
        </mesh>
        <mesh
          ref={toothRef}
          geometry={geometries.tooth}
          position={[0, 0.72, 0.025]}
          scale={[3.8, 3.0, 1]}
          visible={false}
        >
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
      </group>

      {/* Cute Twin White Buck Teeth (Marmot / Rabbit optional) */}
      <group ref={buckTeethGroupRef} position={[0, mouthY - 0.03, 0.026]} visible={showBuckTeeth}>
        <mesh geometry={geometries.buckTooth} position={[-0.052, 0, 0]}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.buckTooth} position={[0.052, 0, 0]}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
      </group>

      {/* Pulsing Red Cartoon Anger Vein '💢' on Forehead (Lv.3 / Lv.4 only!) */}
      <group ref={angerVeinRef} position={[eyeSpread * 0.92, eyeY + 0.32, 0.075]} visible={false}>
        <mesh geometry={geometries.angerCorner} rotation={[0, 0, 0]}>
          <meshBasicMaterial color="#EF4444" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.angerCorner} rotation={[0, 0, Math.PI * 0.5]}>
          <meshBasicMaterial color="#EF4444" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.angerCorner} rotation={[0, 0, Math.PI]}>
          <meshBasicMaterial color="#EF4444" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.angerCorner} rotation={[0, 0, Math.PI * 1.5]}>
          <meshBasicMaterial color="#EF4444" toneMapped={false} />
        </mesh>
      </group>

      {/* Sleek Flat Pixel Sunglasses (three-finger-disco!) */}
      <group ref={sunglassesRef} position={[0, eyeY, 0.09]} visible={false}>
        <mesh geometry={geometries.shadesBridge} position={[0, 0.03, 0]}>
          <meshBasicMaterial color="#1E293B" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.shadesLens} position={[-eyeSpread, 0, 0.005]}>
          <meshBasicMaterial color="#1E293B" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.shadesLens} position={[eyeSpread, 0, 0.005]}>
          <meshBasicMaterial color="#1E293B" toneMapped={false} />
        </mesh>
        <mesh
          geometry={geometries.shadesShine}
          position={[-eyeSpread - 0.06, 0.01, 0.015]}
          rotation={[0, 0, -0.45]}
        >
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        <mesh
          geometry={geometries.shadesShine}
          position={[eyeSpread - 0.06, 0.01, 0.015]}
          rotation={[0, 0, -0.45]}
        >
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
      </group>

      {/* Translucent Sky-Blue Sleep Snot Bubble (pat-sleep-bubble!) */}
      <group ref={sleepBubbleRef} position={[0.14, mouthY + 0.14, 0.09]} visible={false}>
        <mesh geometry={geometries.circleUnit} scale={[0.18, 0.18, 1]}>
          <meshBasicMaterial
            color="#7DD3FC"
            transparent
            opacity={0.72}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh geometry={geometries.circleUnit} position={[-0.05, 0.06, 0.01]} scale={[0.048, 0.032, 1]}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
      </group>

      {/* Orbiting Yellow Dizzy Stars above Forehead (dizzy-spin!) */}
      <group ref={dizzyHaloRef} position={[0, eyeY + 0.56, 0.06]} visible={false}>
        {Array.from({ length: DIZZY_STAR_COUNT }, (_, idx) => (
          <mesh
            key={`dizzy-star-${idx}`}
            ref={(el) => {
              dizzyStarRefs.current[idx] = el;
            }}
            geometry={geometries.outerStar}
            scale={[0.58, 0.58, 1]}
          >
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* Pre-allocated Flying Sweat / Saliva Droplets Pool */}
      <group>
        {Array.from({ length: DROPLET_COUNT }, (_, idx) => (
          <mesh
            key={`face-drop-${idx}`}
            ref={(el) => {
              dropletRefs.current[idx] = el;
            }}
            geometry={geometries.droplet}
            visible={false}
          >
            <meshBasicMaterial color={idx % 2 === 0 ? '#7DD3FC' : '#E0F2FE'} toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* Pre-allocated Laughing Blue Teardrops Pool (tickle-laugh!) */}
      <group>
        {Array.from({ length: TEAR_COUNT }, (_, idx) => (
          <mesh
            key={`laugh-tear-${idx}`}
            ref={(el) => {
              tearRefs.current[idx] = el;
            }}
            geometry={geometries.droplet}
            visible={false}
          >
            <meshBasicMaterial color="#38BDF8" toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
