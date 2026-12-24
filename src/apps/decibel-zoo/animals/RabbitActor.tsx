import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig, type FaceRigFrameSnapshot } from '../scene/CartoonFaceRig';

export interface RabbitActorProps {
  frameRef: { current: FaceRigFrameSnapshot };
}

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

function createPearBodyGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.05);
  shape.bezierCurveTo(1.25, -1.05, 1.38, -0.1, 0.95, 0.65);
  shape.bezierCurveTo(0.62, 1.18, -0.62, 1.18, -0.95, 0.65);
  shape.bezierCurveTo(-1.38, -0.1, -1.25, -1.05, 0, -1.05);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 20);
}

function createNoseTriangleGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.11, 0.05);
  shape.quadraticCurveTo(0, 0.09, 0.11, 0.05);
  shape.quadraticCurveTo(0.14, -0.02, 0, -0.085);
  shape.quadraticCurveTo(-0.14, -0.02, -0.11, 0.05);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 10);
}

export function RabbitActor({ frameRef }: RabbitActorProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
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
    earStretch: 1,
    earVel: 0,
    earTilt: 1.18,
    helicopterBlend: 0,
    rotorSpin: 0,
    hoverLift: 0,
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 24);
    const body = createPearBodyGeometry();
    const head = createRoundedCapsuleGeometry(1.88, 1.56, false);
    const earOuter = createRoundedCapsuleGeometry(0.56, 1.38, true);
    const earInner = createRoundedCapsuleGeometry(0.32, 1.08, true);
    const paw = createRoundedCapsuleGeometry(0.34, 0.48, false);
    const foot = createRoundedCapsuleGeometry(0.76, 0.42, false);
    const nose = createNoseTriangleGeometry();
    const rotorBlur = new THREE.RingGeometry(1.75, 2.55, 36);
    const rotorBlurInner = new THREE.RingGeometry(0.85, 1.35, 32);

    return {
      circle,
      body,
      head,
      earOuter,
      earInner,
      paw,
      foot,
      nose,
      rotorBlur,
      rotorBlurInner,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.head.dispose();
      geometries.earOuter.dispose();
      geometries.earInner.dispose();
      geometries.paw.dispose();
      geometries.foot.dispose();
      geometries.nose.dispose();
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

    // Spring-driven vertical ear stretch: 1.0x at calm -> 4.2x at peak shout!
    const targetEarStretch = isBursting
      ? 2.25
      : 1.0 + stretch * 3.15;
    const earAcc = (targetEarStretch - state.earStretch) * 95 - state.earVel * 7.8;
    state.earVel += earAcc * dt;
    state.earStretch = Math.max(0.85, state.earStretch + state.earVel * dt);

    // Blend into helicopter propeller mode during isBursting
    const targetHeli = isBursting ? 1 : 0;
    state.helicopterBlend += (targetHeli - state.helicopterBlend) * Math.min(1, dt * 11);

    // Ear angle: drooped (±1.18 rad) in calm -> straight up (±0.08 rad) on stretch -> horizontal blades (±1.42 rad) in burst!
    const nonBurstTilt = Math.max(0.08, 1.18 - stretch * 1.15);
    const targetTilt =
      nonBurstTilt * (1 - state.helicopterBlend) + 1.42 * state.helicopterBlend;
    state.earTilt += (targetTilt - state.earTilt) * Math.min(1, dt * 12);

    // Helicopter rotor spin & hover lift
    if (state.helicopterBlend > 0.02) {
      state.rotorSpin += dt * (26 * state.helicopterBlend);
    } else {
      // Smoothly return rotor hub back to facing front
      state.rotorSpin = state.rotorSpin % (Math.PI * 2);
      state.rotorSpin *= Math.max(0, 1 - dt * 10);
    }

    const targetLift = isBursting
      ? 1.12 + Math.sin(state.time * 9) * 0.16
      : snap.tier === 'shout'
        ? Math.abs(Math.sin(state.time * 13)) * 0.24
        : 0;
    state.hoverLift += (targetLift - state.hoverLift) * Math.min(1, dt * 9);

    if (rootRef.current) {
      const hoverSway = isBursting ? Math.sin(state.time * 6) * 0.28 : 0;
      rootRef.current.position.set(hoverSway, -2.25 + state.hoverLift, 0);
      rootRef.current.rotation.z = isBursting ? Math.sin(state.time * 6) * 0.07 : 0;
    }

    // Ground shadow stays planted on grass and shrinks as bunny lifts off!
    if (shadowRef.current) {
      const shadowScale = Math.max(0.42, 1 - state.hoverLift * 0.34);
      shadowRef.current.position.set(0, -state.hoverLift + 0.02, -0.5);
      shadowRef.current.scale.set(1.45 * shadowScale, 0.22 * shadowScale, 1);
    }

    // Body breathing & squash-stretch
    if (bodyRef.current) {
      const breathe = Math.sin(state.time * 2.8) * 0.03;
      const pullStretch = stretch * 0.07;
      bodyRef.current.scale.set(1 - breathe - pullStretch * 0.4, 1 + breathe + pullStretch, 1);
    }

    // Head subtle anticipation bounce
    if (headRef.current) {
      const headJitter =
        snap.tier === 'shout' || isBursting
          ? Math.sin(state.time * 54) * (0.025 + jitter * 0.022)
          : 0;
      headRef.current.position.set(headJitter, 2.26 + stretch * 0.12, 0.14);
    }

    // Twin ears: shoot straight up trembling wildly, or spin like helicopter blades!
    if (rotorHubRef.current) {
      rotorHubRef.current.rotation.y = state.rotorSpin;
    }

    const tremble =
      (snap.tier === 'shout' || stretch > 0.45) && !isBursting
        ? Math.sin(state.time * 64) * (0.07 + jitter * 0.08)
        : Math.sin(state.time * 2.4) * 0.045;

    const earWidthComp = Math.max(0.74, 1 - (state.earStretch - 1) * 0.07);

    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = state.earTilt + tremble;
      leftEarRef.current.scale.set(earWidthComp, state.earStretch, 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = -state.earTilt - tremble * 1.05;
      rightEarRef.current.scale.set(earWidthComp, state.earStretch, 1);
    }

    // Helicopter motion-blur swoosh rings above the spinning ears
    const showRotorBlur = state.helicopterBlend > 0.35;
    if (blurRingOuterRef.current && blurRingInnerRef.current) {
      blurRingOuterRef.current.visible = showRotorBlur;
      blurRingInnerRef.current.visible = showRotorBlur;
      if (showRotorBlur) {
        blurRingOuterRef.current.rotation.z = state.time * 24;
        blurRingInnerRef.current.rotation.z = -state.time * 32;
        const pulse = 0.85 + state.helicopterBlend * 0.25 + Math.sin(state.time * 30) * 0.06;
        blurRingOuterRef.current.scale.set(pulse, 0.28 * pulse, 1);
        blurRingInnerRef.current.scale.set(pulse, 0.24 * pulse, 1);
      }
    }

    // Excited paws & kicking dangling feet during lift-off!
    const pawWave = isBursting
      ? Math.sin(state.time * 22) * 0.48
      : Math.sin(state.time * 4) * 0.08 + stretch * 0.25;
    if (leftPawRef.current) {
      leftPawRef.current.rotation.z = 0.35 + pawWave;
    }
    if (rightPawRef.current) {
      rightPawRef.current.rotation.z = -0.35 - pawWave;
    }

    const kick = isBursting ? Math.sin(state.time * 24) * 0.45 : 0;
    if (leftFootRef.current) {
      leftFootRef.current.rotation.z = 0.08 + kick;
    }
    if (rightFootRef.current) {
      rightFootRef.current.rotation.z = -0.08 - kick;
    }

    if (tailRef.current) {
      const tailWiggle = Math.sin(state.time * (isBursting ? 24 : 5)) * 0.08;
      tailRef.current.position.set(1.06 + tailWiggle, 0.72, -0.26);
    }
  });

  return (
    <group ref={rootRef} position={[0, -2.25, 0]}>
      {/* Ground flat shadow */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, 0.02, -0.5]} scale={[1.45, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Fluffy Cotton-Ball Tail */}
      <mesh ref={tailRef} geometry={geometries.circle} position={[1.06, 0.72, -0.26]} scale={[0.42, 0.42, 1]}>
        <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
      </mesh>

      {/* Cute Flat Bunny Feet with Pink Paw Pads */}
      <group ref={leftFootRef} position={[-0.64, 0.24, -0.08]}>
        <mesh geometry={geometries.foot}>
          <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.12, 0.0, 0.03]} scale={[0.15, 0.11, 1]}>
          <meshBasicMaterial color="#FF9EB5" toneMapped={false} />
        </mesh>
      </group>
      <group ref={rightFootRef} position={[0.64, 0.24, -0.08]}>
        <mesh geometry={geometries.foot}>
          <meshBasicMaterial color="#F1EAD9" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.12, 0.0, 0.03]} scale={[0.15, 0.11, 1]}>
          <meshBasicMaterial color="#FF9EB5" toneMapped={false} />
        </mesh>
      </group>

      {/* Plump Creamy White Body + Soft Belly Patch */}
      <group ref={bodyRef} position={[0, 1.05, 0]}>
        <mesh geometry={geometries.body}>
          <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0, -0.14, 0.04]} scale={[0.66, 0.72, 1]}>
          <meshBasicMaterial color="#FFF1F5" toneMapped={false} />
        </mesh>
        {/* Little Tucked Front Paws */}
        <mesh
          ref={leftPawRef}
          geometry={geometries.paw}
          position={[-0.62, 0.18, 0.08]}
          rotation={[0, 0, 0.35]}
        >
          <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
        </mesh>
        <mesh
          ref={rightPawRef}
          geometry={geometries.paw}
          position={[0.62, 0.18, 0.08]}
          rotation={[0, 0, -0.35]}
        >
          <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
        </mesh>
      </group>

      {/* Bunny Head + Extra-Long Helicopter Ears + Face */}
      <group ref={headRef} position={[0, 2.26, 0.14]}>
        {/* Rotor Hub for Twin Ears (spins around Y during isBursting!) */}
        <group ref={rotorHubRef} position={[0, 0.62, -0.08]}>
          {/* Left Ear */}
          <group ref={leftEarRef} position={[-0.36, 0, 0]} rotation={[0, 0, 1.18]}>
            <mesh geometry={geometries.earOuter}>
              <meshBasicMaterial color="#FFFDF7" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0, 0.12, 0.025]}>
              <meshBasicMaterial color="#FF9EB5" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>

          {/* Right Ear */}
          <group ref={rightEarRef} position={[0.36, 0, 0]} rotation={[0, 0, -1.18]}>
            <mesh geometry={geometries.earOuter}>
              <meshBasicMaterial color="#FFFDF7" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.earInner} position={[0, 0.12, 0.025]}>
              <meshBasicMaterial color="#FF9EB5" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>
        </group>

        {/* Cartoon Helicopter Speed-Blur Rings */}
        <mesh
          ref={blurRingOuterRef}
          geometry={geometries.rotorBlur}
          position={[0, 0.92, 0.06]}
          visible={false}
        >
          <meshBasicMaterial
            color="#FFFFFF"
            transparent
            opacity={0.55}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh
          ref={blurRingInnerRef}
          geometry={geometries.rotorBlurInner}
          position={[0, 0.92, 0.08]}
          visible={false}
        >
          <meshBasicMaterial
            color="#FFD6E2"
            transparent
            opacity={0.62}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* Rounded Creamy White Head */}
        <mesh geometry={geometries.head}>
          <meshBasicMaterial color="#FFFDF7" toneMapped={false} />
        </mesh>

        {/* Cute Strawberry Pink Nose */}
        <mesh geometry={geometries.nose} position={[0, -0.06, 0.12]}>
          <meshBasicMaterial color="#FF789B" toneMapped={false} />
        </mesh>

        {/* 4-Tier Hilarious Cartoon Face */}
        <CartoonFaceRig
          frameRef={frameRef}
          position={[0, 0.02, 0.18]}
          scale={1.08}
          eyeSpread={0.38}
          eyeY={0.14}
          mouthY={-0.25}
          cheekSpread={0.54}
          cheekY={-0.08}
          cheekColor="#FF9EB5"
        />
      </group>
    </group>
  );
}
