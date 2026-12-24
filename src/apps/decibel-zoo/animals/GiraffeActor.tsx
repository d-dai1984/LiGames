import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig, type FaceRigFrameSnapshot } from '../scene/CartoonFaceRig';

export interface GiraffeActorProps {
  frameRef: { current: FaceRigFrameSnapshot };
}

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
  return new THREE.ShapeGeometry(shape, 14);
}

function createTeardropEarGeometry(length: number, width: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(-width, length * 0.35, -width * 0.75, length * 0.85, 0, length);
  shape.bezierCurveTo(width * 0.75, length * 0.85, width, length * 0.35, 0, 0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 14);
}

export function GiraffeActor({ frameRef }: GiraffeActorProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const bodyGroupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftOssiconeRef = useRef<THREE.Group>(null);
  const rightOssiconeRef = useRef<THREE.Group>(null);
  const segRefs = useRef<(THREE.Group | null)[]>([]);
  const legRefs = useRef<(THREE.Group | null)[]>([]);

  const springRef = useRef({
    time: 0,
    prevTargetLen: 1.65,
    neckLen: 1.65,
    neckVel: 0,
    sway: 0,
    swayVel: 0,
    ossiconeLag: 0,
    ossiconeVel: 0,
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 24);
    const torso = createRoundedRectGeometry(2.35, 1.32, 0.64);
    const leg = createRoundedRectGeometry(0.32, 1.35, 0.14);
    const hoof = createRoundedRectGeometry(0.36, 0.24, 0.08);
    const neckSeg = createRoundedRectGeometry(0.68, 0.92, 0.33);
    const maneTuft = createTeardropEarGeometry(0.28, 0.13);
    const headBase = createRoundedRectGeometry(1.36, 1.18, 0.56);
    const snout = createRoundedRectGeometry(0.96, 0.56, 0.27);
    const ear = createTeardropEarGeometry(0.56, 0.24);
    const earInner = createTeardropEarGeometry(0.34, 0.13);
    const ossiconeStem = createRoundedRectGeometry(0.11, 0.42, 0.05);
    const tailStem = createRoundedRectGeometry(0.11, 0.72, 0.05);
    const tailTuft = createTeardropEarGeometry(0.34, 0.16);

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

    // Target neck length: 1.65u at calm -> up to ~7.1u (4.3x!) at peak burst (keeps face crisp & unclipped)
    const targetLen = 1.65 + stretch * 3.85 + (isBursting ? 0.65 : 0);
    const targetDelta = (targetLen - sp.prevTargetLen) / Math.max(0.008, dt);
    sp.prevTargetLen = targetLen;

    // Second-order rubber spring for neck length (bouncy overshoot on stretch & rebound!)
    const lenStiff = isBursting ? 110 : 78;
    const lenDamp = isBursting ? 7.4 : 6.6;
    const lenAcc = (targetLen - sp.neckLen) * lenStiff - sp.neckVel * lenDamp;
    sp.neckVel += lenAcc * dt;
    sp.neckLen = Math.max(1.3, Math.min(7.35, sp.neckLen + sp.neckVel * dt));

    // Lateral rubber-spring sway kicked whenever neck accelerates or rebounds!
    const swayKick =
      Math.max(-18, Math.min(18, -targetDelta * 0.22)) +
      (isBursting ? Math.sin(sp.time * 18) * 14 : 0) +
      (snap.tier === 'shout' ? Math.sin(sp.time * 13) * (4 + jitter * 5) : 0);
    const swayStiff = 34;
    const swayDamp = 3.6;
    const swayAcc = -sp.sway * swayStiff - sp.swayVel * swayDamp + swayKick;
    sp.swayVel += swayAcc * dt;
    sp.sway += sp.swayVel * dt;

    // Secondary spring for ossicone bobble
    const ossAcc = (sp.sway * 1.4 - sp.ossiconeLag) * 65 - sp.ossiconeVel * 5.2;
    sp.ossiconeVel += ossAcc * dt;
    sp.ossiconeLag += sp.ossiconeVel * dt;

    // Root excited hop on high stretch / burst
    if (rootRef.current) {
      const hop = isBursting
        ? Math.abs(Math.sin(sp.time * 14)) * 0.28
        : snap.tier === 'shout'
          ? Math.abs(Math.sin(sp.time * 10)) * 0.08
          : 0;
      rootRef.current.position.set(0, -2.25 + hop, 0);
    }

    // Body subtle squash-and-stretch breathing
    if (bodyGroupRef.current) {
      const breathe = Math.sin(sp.time * 2.4) * 0.025;
      const stretchSquash = Math.min(0.14, (sp.neckLen - 1.75) * 0.02);
      bodyGroupRef.current.scale.set(
        1 + stretchSquash * 0.5 - breathe,
        1 - stretchSquash * 0.4 + breathe,
        1,
      );
    }

    // Tail happy wag
    if (tailRef.current) {
      const wagSpeed = isBursting ? 18 : snap.tier === 'shout' ? 11 : 3.2;
      const wagAmp = isBursting ? 0.55 : 0.18 + stretch * 0.22;
      tailRef.current.rotation.z = -0.35 + Math.sin(sp.time * wagSpeed) * wagAmp;
    }

    // Articulated legs subtle prance during burst
    for (let i = 0; i < legRefs.current.length; i += 1) {
      const leg = legRefs.current[i];
      if (!leg) {
        continue;
      }
      const phase = i * Math.PI * 0.5;
      const prance = isBursting
        ? Math.sin(sp.time * 15 + phase) * 0.18
        : snap.tier === 'shout'
          ? Math.sin(sp.time * 10 + phase) * 0.06
          : 0;
      leg.rotation.z = prance;
    }

    // Articulated 10-segment rubber-spring neck chain!
    // Base anchor of neck on top-right of torso, centered near x = 0.28, y = 1.65
    let curX = 0.26;
    let curY = 1.52;
    let cumAngle = 0;

    const segStep = sp.neckLen / NECK_SEGMENTS;
    const widthTaper = Math.max(0.76, 1 - (sp.neckLen - 1.75) * 0.032);
    const ambientSway = Math.sin(sp.time * 2.0) * 0.045;
    const rubberWave = sp.sway * 0.22 + ambientSway;

    for (let i = 0; i < NECK_SEGMENTS; i += 1) {
      const t = (i + 0.5) / NECK_SEGMENTS;
      // S-curve rubber wobble along the neck!
      const segBend =
        rubberWave * (0.35 + t * 0.95) +
        Math.sin(sp.time * 12 - t * 3.8) * (isBursting ? 0.065 : stretch * 0.025);
      cumAngle = segBend;

      const midX = curX - Math.sin(cumAngle) * (segStep * 0.5);
      const midY = curY + Math.cos(cumAngle) * (segStep * 0.5);

      const segGroup = segRefs.current[i];
      if (segGroup) {
        segGroup.position.set(midX, midY, -0.02 + i * 0.004);
        segGroup.rotation.z = cumAngle;
        // Scale neck capsule height so segments seamlessly overlap at any length (3x-5x!)
        const segScaleY = Math.max(0.45, (segStep * 1.48) / 0.92);
        const taper = widthTaper * (1 - t * 0.16);
        segGroup.scale.set(taper, segScaleY, 1);
      }

      curX -= Math.sin(cumAngle) * segStep;
      curY += Math.cos(cumAngle) * segStep;
    }

    // Head rides at the top tip of the rubber neck!
    if (headGroupRef.current) {
      const trembleX =
        isBursting || snap.tier === 'shout'
          ? Math.sin(sp.time * 52) * (0.04 + jitter * 0.03)
          : 0;
      const trembleY =
        isBursting || snap.tier === 'shout'
          ? Math.cos(sp.time * 47) * (0.03 + jitter * 0.02)
          : 0;
      headGroupRef.current.position.set(curX + trembleX, curY + 0.34 + trembleY, 0.18);
      headGroupRef.current.rotation.z = cumAngle * 0.72 + Math.sin(sp.time * 9) * (isBursting ? 0.08 : 0.015);
      const headPop = 1 + (isBursting ? 0.11 : stretch * 0.06);
      headGroupRef.current.scale.setScalar(headPop);
    }

    // Ears perk and flap wildly with dB
    const earFlap =
      Math.sin(sp.time * (isBursting ? 26 : 6)) *
      (0.08 + stretch * 0.25 + (isBursting ? 0.22 : 0));
    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = 0.88 - stretch * 0.35 + earFlap;
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = -0.88 + stretch * 0.35 - earFlap;
    }

    // Ossicones bobble with spring lag
    if (leftOssiconeRef.current) {
      leftOssiconeRef.current.rotation.z = 0.18 + sp.ossiconeLag * 0.35;
    }
    if (rightOssiconeRef.current) {
      rightOssiconeRef.current.rotation.z = -0.18 + sp.ossiconeLag * 0.35;
    }
  });

  return (
    <group ref={rootRef} position={[0, -2.25, 0]}>
      {/* Ground soft flat shadow ellipse */}
      <mesh geometry={geometries.circle} position={[-0.1, 0.02, -0.55]} scale={[1.65, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Back Legs (deeper golden ochre) */}
      <group
        ref={(el) => {
          legRefs.current[0] = el;
        }}
        position={[-0.95, 1.25, -0.32]}
      >
        <mesh geometry={geometries.leg} position={[0, -0.58, 0]}>
          <meshBasicMaterial color="#E2AA20" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.hoof} position={[0, -1.16, 0.02]}>
          <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
        </mesh>
      </group>
      <group
        ref={(el) => {
          legRefs.current[1] = el;
        }}
        position={[0.38, 1.25, -0.32]}
      >
        <mesh geometry={geometries.leg} position={[0, -0.58, 0]}>
          <meshBasicMaterial color="#E2AA20" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.hoof} position={[0, -1.16, 0.02]}>
          <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
        </mesh>
      </group>

      {/* Swishing Tail */}
      <group ref={tailRef} position={[-1.22, 1.56, -0.26]} rotation={[0, 0, -0.35]}>
        <mesh geometry={geometries.tailStem} position={[0, -0.34, 0]}>
          <meshBasicMaterial color="#E2AA20" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.tailTuft} position={[0, -0.68, 0.02]} rotation={[0, 0, Math.PI]}>
          <meshBasicMaterial color="#7A451E" toneMapped={false} />
        </mesh>
      </group>

      {/* Plump Golden Torso + Cocoa Spots */}
      <group ref={bodyGroupRef} position={[-0.22, 1.38, 0]}>
        <mesh geometry={geometries.torso}>
          <meshBasicMaterial color="#F7C331" toneMapped={false} />
        </mesh>
        {/* Body Cocoa Spots */}
        <mesh geometry={geometries.circle} position={[-0.68, 0.16, 0.04]} scale={[0.28, 0.24, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.12, -0.18, 0.04]} scale={[0.32, 0.25, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.42, 0.18, 0.04]} scale={[0.24, 0.2, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.82, -0.32, 0.04]} scale={[0.18, 0.16, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>
      </group>

      {/* Front Legs (bright golden yellow) */}
      <group
        ref={(el) => {
          legRefs.current[2] = el;
        }}
        position={[-0.62, 1.22, 0.08]}
      >
        <mesh geometry={geometries.leg} position={[0, -0.56, 0]}>
          <meshBasicMaterial color="#F7C331" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.hoof} position={[0, -1.14, 0.02]}>
          <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
        </mesh>
      </group>
      <group
        ref={(el) => {
          legRefs.current[3] = el;
        }}
        position={[0.66, 1.22, 0.08]}
      >
        <mesh geometry={geometries.leg} position={[0, -0.56, 0]}>
          <meshBasicMaterial color="#F7C331" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.hoof} position={[0, -1.14, 0.02]}>
          <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
        </mesh>
      </group>

      {/* 10-Segment Articulated Rubber-Spring Neck */}
      <group>
        {NECK_SPOT_CONFIG.map((cfg, idx) => (
          <group
            key={`neck-seg-${idx}`}
            ref={(el) => {
              segRefs.current[idx] = el;
            }}
            position={[0.26, 1.6 + idx * 0.2, -0.02 + idx * 0.004]}
          >
            {/* Cute brown mane tuft along left back edge */}
            <mesh
              geometry={geometries.maneTuft}
              position={[-0.36, 0.05, -0.03]}
              rotation={[0, 0, Math.PI * 0.45]}
            >
              <meshBasicMaterial color="#8C5327" toneMapped={false} />
            </mesh>
            {/* Golden neck capsule */}
            <mesh geometry={geometries.neckSeg}>
              <meshBasicMaterial color="#F7C331" toneMapped={false} />
            </mesh>
            {/* Crisp unstretched cocoa spot */}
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

      {/* Giraffe Head + Ossicones + Ears + 4-Tier CartoonFaceRig */}
      <group ref={headGroupRef} position={[0.26, 3.6, 0.18]}>
        {/* Twin Cute Ossicones */}
        <group ref={leftOssiconeRef} position={[-0.26, 0.56, -0.04]} rotation={[0, 0, 0.18]}>
          <mesh geometry={geometries.ossiconeStem} position={[0, 0.16, 0]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, 0.42, 0.02]} scale={[0.15, 0.15, 1]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightOssiconeRef} position={[0.26, 0.56, -0.04]} rotation={[0, 0, -0.18]}>
          <mesh geometry={geometries.ossiconeStem} position={[0, 0.16, 0]}>
            <meshBasicMaterial color="#8C5327" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, 0.42, 0.02]} scale={[0.15, 0.15, 1]}>
            <meshBasicMaterial color="#6B3C1B" toneMapped={false} />
          </mesh>
        </group>

        {/* Teardrop Ears */}
        <group ref={leftEarRef} position={[-0.56, 0.3, -0.05]} rotation={[0, 0, 0.88]}>
          <mesh geometry={geometries.ear}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.earInner} position={[0, 0.11, 0.02]}>
            <meshBasicMaterial color="#E2AA20" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightEarRef} position={[0.56, 0.3, -0.05]} rotation={[0, 0, -0.88]}>
          <mesh geometry={geometries.ear}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.earInner} position={[0, 0.11, 0.02]}>
            <meshBasicMaterial color="#E2AA20" toneMapped={false} />
          </mesh>
        </group>

        {/* Rounded Golden Head */}
        <mesh geometry={geometries.headBase} position={[0, 0.02, 0]}>
          <meshBasicMaterial color="#F7C331" toneMapped={false} />
        </mesh>

        {/* Forehead spot accent (positioned cleanly above right eye) */}
        <mesh geometry={geometries.circle} position={[0.42, 0.46, 0.03]} scale={[0.11, 0.085, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>

        {/* Warm Cream Snout Patch + Cute Nostrils */}
        <mesh geometry={geometries.snout} position={[0, -0.24, 0.04]}>
          <meshBasicMaterial color="#FCE07A" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.14, -0.08, 0.08]} scale={[0.045, 0.032, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.14, -0.08, 0.08]} scale={[0.045, 0.032, 1]}>
          <meshBasicMaterial color="#8C5327" toneMapped={false} />
        </mesh>

        {/* 4-Tier Hilarious Cartoon Face */}
        <CartoonFaceRig
          frameRef={frameRef}
          position={[0, 0.04, 0.16]}
          scale={1.06}
          eyeSpread={0.31}
          eyeY={0.18}
          mouthY={-0.24}
          cheekSpread={0.44}
          cheekY={-0.02}
          cheekColor="#FF8CA4"
        />
      </group>
    </group>
  );
}
