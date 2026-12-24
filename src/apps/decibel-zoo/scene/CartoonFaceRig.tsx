import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';

export interface FaceRigFrameSnapshot {
  db: number;
  stretch: number;
  jitter: number;
  burstCharge: number;
  isBursting: boolean;
  tier: 'calm' | 'talk' | 'shout' | 'burst';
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
  const sag = width * 0.34;
  shape.moveTo(-half, 0);
  shape.quadraticCurveTo(0, -sag, half, 0);
  shape.quadraticCurveTo(0, -sag - thickness, -half, 0);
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
  const segments = 36;
  const stroke = (outerR - innerR) * 0.24;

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

  const leftCheekRef = useRef<THREE.Mesh>(null);
  const rightCheekRef = useRef<THREE.Mesh>(null);

  const calmSmileRef = useRef<THREE.Mesh>(null);
  const openMouthGroupRef = useRef<THREE.Group>(null);
  const tongueRef = useRef<THREE.Mesh>(null);
  const toothRef = useRef<THREE.Mesh>(null);

  const animRef = useRef({
    time: 0,
    blinkTimer: 2.4,
    blinkElapsed: 0,
    isBlinking: false,
    starSpin: 0,
    eyePop: 0,
    mouthOpen: 0,
    cheekPuff: 0,
  });

  const geometries = useMemo(() => {
    const circleUnit = new THREE.CircleGeometry(1, 28);
    const smile = new THREE.ShapeGeometry(createSmileShape(0.34, 0.055), 14);
    const outerStar = new THREE.ShapeGeometry(createStarShape(0.19, 0.088, 5));
    const innerStar = new THREE.ShapeGeometry(createStarShape(0.095, 0.045, 5));
    const spiral = new THREE.ShapeGeometry(createSpiralArcShape(0.04, 0.165, 1.55));
    const tooth = new THREE.ShapeGeometry(createRoundedPillShape(0.14, 0.062), 8);
    return { circleUnit, smile, outerStar, innerStar, spiral, tooth };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circleUnit.dispose();
      geometries.smile.dispose();
      geometries.outerStar.dispose();
      geometries.innerStar.dispose();
      geometries.spiral.dispose();
      geometries.tooth.dispose();
    };
  }, [geometries]);

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
    state.time += dt;

    const tier = snap.isBursting ? 'burst' : snap.tier;
    const stretch = Math.max(0, Math.min(1.5, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));

    // Natural calm blinking state machine
    if (tier === 'calm') {
      if (state.isBlinking) {
        state.blinkElapsed += dt;
        if (state.blinkElapsed >= 0.16) {
          state.isBlinking = false;
          state.blinkElapsed = 0;
          state.blinkTimer = 2.4 + ((Math.sin(state.time * 7.3) + 1) * 0.9);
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

    // Smooth target blending for eyes, mouth, and cheeks
    const targetEyePop =
      tier === 'burst'
        ? 1.35
        : tier === 'shout'
          ? 1.15
          : tier === 'talk'
            ? 0.65
            : 0;
    const targetMouthOpen =
      tier === 'burst'
        ? 1.25
        : tier === 'shout'
          ? 0.92 + stretch * 0.28
          : tier === 'talk'
            ? 0.36 + stretch * 0.32
            : 0;
    const targetCheekPuff =
      tier === 'burst'
        ? 1.45
        : tier === 'shout'
          ? 1.18
          : tier === 'talk'
            ? 0.68
            : showCheeksInCalm
              ? 0.48
              : 0;

    const lerpRate = Math.min(1, dt * 16);
    state.eyePop += (targetEyePop - state.eyePop) * lerpRate;
    state.mouthOpen += (targetMouthOpen - state.mouthOpen) * lerpRate;
    state.cheekPuff += (targetCheekPuff - state.cheekPuff) * lerpRate;

    // Whole face micro-tremble on shout / burst
    if (rootRef.current) {
      const shakeMag =
        tier === 'burst'
          ? 0.045 + jitter * 0.032
          : tier === 'shout'
            ? 0.018 + jitter * 0.022
            : 0;
      const sx = Math.sin(state.time * 58) * shakeMag;
      const sy = Math.cos(state.time * 67) * shakeMag;
      rootRef.current.position.set(
        position[0] + sx,
        position[1] + sy,
        position[2],
      );
      const facePulse =
        tier === 'burst'
          ? 1 + Math.sin(state.time * 28) * 0.055
          : 1;
      rootRef.current.scale.setScalar(scale * facePulse);
    }

    // Eyes: calm dot -> talk wide sclera -> shout popping bulging -> burst spinning stars
    const showSclera = tier !== 'calm' || state.eyePop > 0.08;
    const isBurstEyes = tier === 'burst';
    const isShoutEyes = tier === 'shout';

    const leftEye = leftEyeGroupRef.current;
    const rightEye = rightEyeGroupRef.current;
    if (leftEye && rightEye) {
      const bulgeScale =
        tier === 'burst'
          ? 1.38 + Math.sin(state.time * 34) * 0.09
          : tier === 'shout'
            ? 1.24 + Math.sin(state.time * 42) * 0.07
            : tier === 'talk'
              ? 1.06
              : 1.0;

      const eyeJitter = isShoutEyes || isBurstEyes ? 0.018 + jitter * 0.016 : 0;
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

      // Comedic asymmetric pop during shout!
      const asymL = isShoutEyes ? 1.08 : 1.0;
      const asymR = isShoutEyes ? 0.94 : 1.0;
      leftEye.scale.set(bulgeScale * asymL, bulgeScale * asymL * blinkSquash, 1);
      rightEye.scale.set(bulgeScale * asymR, bulgeScale * asymR * blinkSquash, 1);
    }

    if (leftScleraRef.current && rightScleraRef.current) {
      leftScleraRef.current.visible = showSclera;
      rightScleraRef.current.visible = showSclera;
      const scleraRadius = 0.085 + state.eyePop * 0.095;
      leftScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.06, 1);
      rightScleraRef.current.scale.set(scleraRadius, scleraRadius * 1.06, 1);
    }

    if (leftPupilGroupRef.current && rightPupilGroupRef.current) {
      leftPupilGroupRef.current.visible = !isBurstEyes;
      rightPupilGroupRef.current.visible = !isBurstEyes;

      const pupilScale =
        tier === 'shout'
          ? 0.68
          : tier === 'talk'
            ? 0.92
            : 1.0;

      const dartX =
        tier === 'shout'
          ? Math.sin(state.time * 47) * 0.042
          : tier === 'talk'
            ? Math.sin(state.time * 7.5) * 0.022
            : 0;
      const dartY =
        tier === 'shout'
          ? Math.cos(state.time * 51) * 0.036
          : tier === 'talk'
            ? Math.abs(Math.sin(state.time * 6)) * 0.015
            : 0;

      // Cross-eyed / goofy divergent offset during shout
      const goofyOffset = tier === 'shout' ? 0.026 : 0;
      leftPupilGroupRef.current.position.set(dartX + goofyOffset, dartY + goofyOffset * 0.5, 0.025);
      rightPupilGroupRef.current.position.set(-dartX - goofyOffset * 0.5, -dartY, 0.025);
      leftPupilGroupRef.current.scale.setScalar(pupilScale);
      rightPupilGroupRef.current.scale.setScalar(pupilScale);
    }

    if (leftStarGroupRef.current && rightStarGroupRef.current) {
      leftStarGroupRef.current.visible = isBurstEyes;
      rightStarGroupRef.current.visible = isBurstEyes;
      if (isBurstEyes) {
        state.starSpin += dt * 11.5;
        leftStarGroupRef.current.rotation.z = state.starSpin;
        rightStarGroupRef.current.rotation.z = -state.starSpin;
        const starPulse = 1 + Math.sin(state.time * 26) * 0.14;
        leftStarGroupRef.current.scale.setScalar(starPulse);
        rightStarGroupRef.current.scale.setScalar(starPulse);
      }
    }

    // Rosy puffed cheeks
    if (leftCheekRef.current && rightCheekRef.current) {
      const visible = state.cheekPuff > 0.04;
      leftCheekRef.current.visible = visible;
      rightCheekRef.current.visible = visible;
      const puffW = 0.115 * state.cheekPuff * (1 + Math.sin(state.time * 24) * (tier === 'shout' || tier === 'burst' ? 0.09 : 0));
      const puffH = 0.082 * state.cheekPuff;
      leftCheekRef.current.scale.set(puffW, puffH, 1);
      rightCheekRef.current.scale.set(puffW, puffH, 1);
    }

    // Mouth: calm smile -> open oval -> huge screaming O-mouth with pink tongue
    const isCalmMouth = state.mouthOpen < 0.14;
    if (calmSmileRef.current) {
      calmSmileRef.current.visible = isCalmMouth;
      const gentleSmile = 1 + Math.sin(state.time * 2.5) * 0.04;
      calmSmileRef.current.scale.set(gentleSmile, gentleSmile, 1);
    }

    if (openMouthGroupRef.current) {
      openMouthGroupRef.current.visible = !isCalmMouth;
      if (!isCalmMouth) {
        const wobble =
          tier === 'burst' || tier === 'shout'
            ? 1 + Math.sin(state.time * 38) * 0.09
            : 1 + Math.sin(state.time * 16) * 0.04;
        const openX = (0.11 + state.mouthOpen * 0.14) * mouthScaleMultiplier * wobble;
        const openY = (0.1 + state.mouthOpen * 0.21) * mouthScaleMultiplier * (2 - wobble);
        openMouthGroupRef.current.scale.set(openX, openY, 1);
      }
    }

    if (tongueRef.current) {
      tongueRef.current.visible = state.mouthOpen > 0.35;
      const tongueWag = tier === 'burst' || tier === 'shout' ? Math.sin(state.time * 32) * 0.12 : 0;
      tongueRef.current.position.set(tongueWag, -0.44, 0.02);
    }

    if (toothRef.current) {
      toothRef.current.visible = tier === 'shout' || tier === 'burst';
    }
  });

  return (
    <group ref={rootRef} position={position} scale={scale}>
      {/* Left Eye */}
      <group ref={leftEyeGroupRef} position={[-eyeSpread, eyeY, 0]}>
        <mesh ref={leftScleraRef} geometry={geometries.circleUnit} position={[0, 0, 0.01]} visible={false}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        <group ref={leftPupilGroupRef} position={[0, 0, 0.025]}>
          <mesh geometry={geometries.circleUnit} scale={[0.072, 0.076, 1]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[-0.024, 0.028, 0.015]} scale={[0.022, 0.022, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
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
      </group>

      {/* Right Eye */}
      <group ref={rightEyeGroupRef} position={[eyeSpread, eyeY, 0]}>
        <mesh ref={rightScleraRef} geometry={geometries.circleUnit} position={[0, 0, 0.01]} visible={false}>
          <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
        </mesh>
        <group ref={rightPupilGroupRef} position={[0, 0, 0.025]}>
          <mesh geometry={geometries.circleUnit} scale={[0.072, 0.076, 1]}>
            <meshBasicMaterial color={eyeColor} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circleUnit} position={[-0.024, 0.028, 0.015]} scale={[0.022, 0.022, 1]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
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
      </group>

      {/* Rosy Cheeks */}
      <mesh
        ref={leftCheekRef}
        geometry={geometries.circleUnit}
        position={[-cheekSpread, cheekY, 0.005]}
      >
        <meshBasicMaterial color={cheekColor} toneMapped={false} />
      </mesh>
      <mesh
        ref={rightCheekRef}
        geometry={geometries.circleUnit}
        position={[cheekSpread, cheekY, 0.005]}
      >
        <meshBasicMaterial color={cheekColor} toneMapped={false} />
      </mesh>

      {/* Calm Smile */}
      <mesh
        ref={calmSmileRef}
        geometry={geometries.smile}
        position={[0, mouthY + 0.03, 0.02]}
      >
        <meshBasicMaterial color={eyeColor} toneMapped={false} />
      </mesh>

      {/* Dynamic Open / Screaming O-Mouth */}
      <group
        ref={openMouthGroupRef}
        position={[0, mouthY - 0.03, 0.02]}
        visible={false}
      >
        <mesh geometry={geometries.circleUnit}>
          <meshBasicMaterial color={mouthInnerColor} toneMapped={false} />
        </mesh>
        <mesh
          ref={tongueRef}
          geometry={geometries.circleUnit}
          position={[0, -0.44, 0.02]}
          scale={[0.66, 0.44, 1]}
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
    </group>
  );
}
