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
  tier: 'calm' | 'talk' | 'shout' | 'burst';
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

    const tier = snap.isBursting ? 'burst' : snap.tier;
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
    const canBlink = tier === 'calm' && !activeEgg;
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

    // Smooth target blending for eyes, mouth, cheeks
    const targetEyePop =
      isSleep || isTickle || isSneezeWindup || isBoopWindup
        ? 0
        : isDizzy || isSneezeBlast
          ? 1.25
          : isPinch
            ? 0.8
            : tier === 'burst'
              ? 1.45
              : tier === 'shout'
                ? 1.22
                : tier === 'talk'
                  ? 0.65
                  : 0;

    const targetMouthOpen = isSleep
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
                  : tier === 'burst'
                    ? 1.35
                    : tier === 'shout'
                      ? 1.0 + stretch * 0.3
                      : tier === 'talk'
                        ? 0.38 + stretch * 0.32
                        : 0;

    const targetCheekPuff = isSleep
      ? 0.85
      : isTickle || isSneezeBlast
        ? 1.32
        : tier === 'burst'
          ? 1.48
          : tier === 'shout'
            ? 1.22
            : tier === 'talk'
              ? 0.78
              : showCheeksInCalm
                ? 0.64
                : 0;

    const lerpRate = Math.min(1, dt * 16);
    state.eyePop += (targetEyePop - state.eyePop) * lerpRate;
    state.mouthOpen += (targetMouthOpen - state.mouthOpen) * lerpRate;
    state.cheekPuff += (targetCheekPuff - state.cheekPuff) * lerpRate;

    // Whole face micro-tremble on shout / burst / sneeze / tickle
    if (rootRef.current) {
      const shakeMag =
        isSneezeWindup
          ? 0.032
          : isTickle
            ? 0.03
            : tier === 'burst' || isSneezeBlast
              ? 0.048 + jitter * 0.034
              : tier === 'shout'
                ? 0.022 + jitter * 0.024
                : 0;
      const sx = Math.sin(state.time * 58) * shakeMag;
      const sy = Math.cos(state.time * 67) * shakeMag;
      rootRef.current.position.set(position[0] + sx, position[1] + sy, position[2]);
      const facePulse =
        tier === 'burst'
          ? 1 + Math.sin(state.time * 28) * 0.055
          : isDisco
            ? 1 + Math.sin(state.time * 14) * 0.04
            : 1;
      rootRef.current.scale.setScalar(scale * facePulse);
    }

    // Eye rendering modes
    const isBurstEyes = tier === 'burst' && !isTickle && !isSleep && !isDizzy && !isDodge;
    const isShoutEyes = (tier === 'shout' || isSneezeBlast) && !isTickle && !isSleep && !isDizzy && !isDodge;
    const showLeftChevron = isTickle || isDodge || isSneezeWindup || isBoopWindup;
    const showRightChevron = isTickle || isSneezeWindup || isBoopWindup;
    const showSleepEyes = isSleep;
    const showDizzySpirals = isDizzy;

    const showLeftSclera = !showLeftChevron && !showSleepEyes && (showDizzySpirals || state.eyePop > 0.08);
    const showRightSclera = !showRightChevron && !showSleepEyes && (showDizzySpirals || state.eyePop > 0.08);

    const leftEye = leftEyeGroupRef.current;
    const rightEye = rightEyeGroupRef.current;
    if (leftEye && rightEye) {
      const bulgeScale = isDizzy
        ? 1.24
        : isBurstEyes
          ? 1.42 + Math.sin(state.time * 34) * 0.09
          : isShoutEyes
            ? 1.28 + Math.sin(state.time * 42) * 0.08
            : tier === 'talk' || isPinch
              ? 1.08
              : 1.0;

      const eyeJitter = isShoutEyes || isBurstEyes || isSneezeWindup ? 0.02 + jitter * 0.018 : 0;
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

      // Unhinged asymmetric eyeball bulge on shout/burst!
      const asymL = isShoutEyes || isBurstEyes ? 1.16 : 1.0;
      const asymR = isShoutEyes || isBurstEyes ? 0.92 : 1.0;
      leftEye.scale.set(bulgeScale * asymL, bulgeScale * asymL * blinkSquash, 1);
      rightEye.scale.set(bulgeScale * asymR, bulgeScale * asymR * blinkSquash, 1);
    }

    if (leftScleraRef.current && rightScleraRef.current) {
      leftScleraRef.current.visible = showLeftSclera;
      rightScleraRef.current.visible = showRightSclera;
      const scleraRadius = 0.095 + state.eyePop * 0.105;
      leftScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.08, 1);
      rightScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.08, 1);
    }

    // Kawaii 1.45x calm sparkle eyes -> shrinking cross-eyed vibrating pupils on shout
    const showLeftPupil = !showLeftChevron && !showSleepEyes && !showDizzySpirals && !isBurstEyes;
    const showRightPupil = !showRightChevron && !showSleepEyes && !showDizzySpirals && !isBurstEyes;

    if (leftPupilGroupRef.current && rightPupilGroupRef.current) {
      leftPupilGroupRef.current.visible = showLeftPupil;
      rightPupilGroupRef.current.visible = showRightPupil;

      // 1.45x bigger adorable eyes in calm!
      const pupilScale = isShoutEyes
        ? 0.56
        : tier === 'talk' || isPinch
          ? 0.92
          : 1.45;

      const dartX = isShoutEyes
        ? Math.sin(state.time * 49) * 0.046
        : isDodge
          ? 0.032
          : tier === 'talk'
            ? Math.sin(state.time * 7.5) * 0.022
            : 0;
      const dartY = isShoutEyes
        ? Math.cos(state.time * 53) * 0.04
        : tier === 'talk'
          ? Math.abs(Math.sin(state.time * 6)) * 0.015
          : 0;

      // Cross-eyed / goofy divergent offset during shout
      const goofyOffset = isShoutEyes ? 0.036 : 0;
      leftPupilGroupRef.current.position.set(dartX + goofyOffset, dartY + goofyOffset * 0.55, 0.025);
      rightPupilGroupRef.current.position.set(-dartX - goofyOffset * 0.8, -dartY - goofyOffset * 0.25, 0.025);
      leftPupilGroupRef.current.scale.setScalar(pupilScale);
      rightPupilGroupRef.current.scale.setScalar(pupilScale);
    }

    // Burst spinning golden stars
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

    // Chevron '> <' eyes (tickle, dodge wink, sneeze windup, boop squish)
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
        (1 + Math.sin(state.time * 24) * (tier === 'shout' || tier === 'burst' || isTickle ? 0.1 : 0));
      const puffH = 0.088 * state.cheekPuff;
      leftCheekRef.current.scale.set(puffW, puffH, 1);
      rightCheekRef.current.scale.set(puffW, puffH, 1);
    }

    // Mouth: calm smile/omega -> open oval -> jaw-dropping screaming O-mouth
    const isCalmMouth = state.mouthOpen < 0.14;
    if (calmSmileRef.current) {
      calmSmileRef.current.visible = isCalmMouth;
      const gentleSmile = 1 + Math.sin(state.time * 2.5) * 0.04;
      calmSmileRef.current.scale.set(gentleSmile, gentleSmile, 1);
    }

    // Cheeky side sticking-out tongue during dodge-poke!
    if (cheekyTongueRef.current) {
      cheekyTongueRef.current.visible = isDodge;
      if (isDodge) {
        cheekyTongueRef.current.rotation.z = -0.35 + Math.sin(state.time * 18) * 0.16;
      }
    }

    if (openMouthGroupRef.current) {
      openMouthGroupRef.current.visible = !isCalmMouth;
      if (!isCalmMouth) {
        const wobble =
          tier === 'burst' || tier === 'shout' || isSneezeBlast
            ? 1 + Math.sin(state.time * 38) * 0.1
            : 1 + Math.sin(state.time * 16) * 0.04;
        const openX = (0.12 + state.mouthOpen * 0.16) * mouthScaleMultiplier * wobble;
        const openY = (0.11 + state.mouthOpen * 0.24) * mouthScaleMultiplier * (2 - wobble);
        openMouthGroupRef.current.scale.set(openX, openY, 1);
      }
    }

    if (tongueRef.current) {
      tongueRef.current.visible = state.mouthOpen > 0.34;
      const tongueWag =
        tier === 'burst' || tier === 'shout' || isSneezeBlast
          ? Math.sin(state.time * 34) * 0.15
          : 0;
      tongueRef.current.position.set(tongueWag, -0.44, 0.02);
    }

    if (toothRef.current) {
      toothRef.current.visible = !showBuckTeeth && (tier === 'shout' || tier === 'burst' || isSneezeBlast);
    }

    if (buckTeethGroupRef.current) {
      buckTeethGroupRef.current.visible =
        showBuckTeeth && (isCalmMouth || tier === 'shout' || tier === 'burst' || isSneezeBlast);
      if (showBuckTeeth) {
        if (isCalmMouth) {
          buckTeethGroupRef.current.position.set(0, mouthY - 0.03, 0.015);
          buckTeethGroupRef.current.scale.setScalar(1.0);
        } else {
          // Vibrating giant buck teeth hanging at top edge of wide screaming mouth!
          const topY = mouthY - 0.03 + (0.11 + state.mouthOpen * 0.24) * mouthScaleMultiplier * 0.62;
          buckTeethGroupRef.current.position.set(
            Math.sin(state.time * 52) * 0.012,
            topY,
            0.045,
          );
          const teethScale = 1.05 + state.mouthOpen * 0.45;
          buckTeethGroupRef.current.scale.setScalar(teethScale);
        }
      }
    }

    // Pulsing red cartoon anger vein '💢' during shout / burst!
    if (angerVeinRef.current) {
      const showAnger = (tier === 'shout' || tier === 'burst') && !isSleep && !isTickle && !isDisco;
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

    // Flying cartoon sweat / saliva droplets during shout, burst, and sneeze blast!
    state.dropletCooldown -= dt;
    const emitDroplets = tier === 'shout' || tier === 'burst' || isSneezeBlast;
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
      state.dropletCooldown = tier === 'burst' || isSneezeBlast ? 0.075 : 0.14;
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

      {/* Cheeky Side Pink Tongue (dodge-poke!) */}
      <group ref={cheekyTongueRef} position={[0.12, mouthY - 0.04, 0.03]} visible={false}>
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

      {/* Pulsing Red Cartoon Anger Vein '💢' on Forehead (shout / burst) */}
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
