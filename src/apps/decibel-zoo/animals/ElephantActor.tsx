import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig, type FaceRigFrameSnapshot } from '../scene/CartoonFaceRig';

export interface ElephantActorProps {
  frameRef: { current: FaceRigFrameSnapshot };
}

const TRUNK_SEGMENTS = 12;
const BLAST_PARTICLE_COUNT = 28;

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
  return new THREE.ShapeGeometry(shape, 14);
}

function createElephantEarGeometry(width: number, height: number): THREE.ShapeGeometry {
  // Iconic big rounded fan ear anchored near x = 0 extending rightward
  const shape = new THREE.Shape();
  shape.moveTo(0, height * 0.32);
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

export function ElephantActor({ frameRef }: ElephantActorProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const trunkSegRefs = useRef<(THREE.Group | null)[]>([]);
  const trunkTipRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const blastMeshRefs = useRef<(THREE.Mesh | null)[]>([]);

  const animRef = useRef<{
    time: number;
    uncurl: number;
    uncurlVel: number;
    blastCooldown: number;
    seed: number;
    particles: TrunkParticle[];
  }>({
    time: 0,
    uncurl: 0,
    uncurlVel: 0,
    blastCooldown: 0,
    seed: 17,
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
    const body = createRoundedRectGeometry(2.65, 1.92, 0.92);
    const leg = createRoundedRectGeometry(0.56, 1.05, 0.24);
    const head = createRoundedRectGeometry(1.96, 1.72, 0.82);
    const earOuter = createElephantEarGeometry(1.55, 1.82);
    const earInner = createElephantEarGeometry(1.1, 1.28);
    const trunkSeg = createRoundedRectGeometry(0.42, 0.56, 0.2);
    const trunkCrease = createRoundedRectGeometry(0.24, 0.055, 0.025);
    const trunkNozzle = createRoundedRectGeometry(0.46, 0.28, 0.13);
    const tailStem = createRoundedRectGeometry(0.11, 0.65, 0.05);
    const heart = createHeartGeometry(0.24);
    const star = createStarGeometry(0.22);
    const confettiPill = createRoundedRectGeometry(0.32, 0.15, 0.07);

    return {
      circle,
      body,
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
        const spread = (nextRand() - 0.5) * 0.72;
        const cos = Math.cos(spread);
        const sin = Math.sin(spread);
        const vxDir = dirX * cos - dirY * sin;
        const vyDir = dirX * sin + dirY * cos;
        const speed = (4.6 + nextRand() * 5.2) * power;
        p.active = true;
        p.x = tipX;
        p.y = tipY;
        p.vx = vxDir * speed;
        p.vy = vyDir * speed + 1.2;
        p.rot = nextRand() * Math.PI * 2;
        p.vRot = (nextRand() - 0.5) * 12;
        p.age = 0;
        p.life = 0.75 + nextRand() * 0.65;
        p.size = 0.72 + nextRand() * 0.75;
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

    // Party-horn trunk uncurl spring (0 = cute J-curl -> 1.2 = full 3.8x party-horn blast!)
    const targetUncurl = Math.min(1.25, stretch + (isBursting ? 0.35 : 0));
    const acc = (targetUncurl - state.uncurl) * 92 - state.uncurlVel * 7.2;
    state.uncurlVel += acc * dt;
    state.uncurl = Math.max(0, state.uncurl + state.uncurlVel * dt);

    // Subtle body stomp & ear-flap recoil
    if (rootRef.current) {
      const stomp = isBursting
        ? Math.abs(Math.sin(state.time * 12)) * 0.22
        : snap.tier === 'shout'
          ? Math.abs(Math.sin(state.time * 9)) * 0.08
          : 0;
      rootRef.current.position.set(0, -2.25 + stomp, 0);
    }

    if (bodyRef.current) {
      const breathe = Math.sin(state.time * 2.2) * 0.025;
      const puff = isBursting ? 0.06 : stretch * 0.03;
      bodyRef.current.scale.set(1 + puff + breathe, 1 - breathe + puff * 0.4, 1);
    }

    // Oversized Ears flapping wildly!
    const flapSpeed = isBursting ? 24 : snap.tier === 'shout' ? 16 : 2.6;
    const flapAmp = isBursting
      ? 0.52
      : snap.tier === 'shout'
        ? 0.38 + jitter * 0.12
        : 0.07 + stretch * 0.24;
    const flapWave = Math.sin(state.time * flapSpeed) * flapAmp;
    const earScaleBoost = 1 + stretch * 0.16 + (isBursting ? 0.14 : 0);

    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = -0.14 - flapWave;
      leftEarRef.current.scale.set(-earScaleBoost, earScaleBoost * (1 + Math.abs(flapWave) * 0.15), 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = 0.14 + flapWave;
      rightEarRef.current.scale.set(earScaleBoost, earScaleBoost * (1 + Math.abs(flapWave) * 0.15), 1);
    }

    if (headRef.current) {
      const headBob = Math.sin(state.time * flapSpeed) * (isBursting ? 0.06 : 0.015);
      headRef.current.position.set(0, 2.28 + headBob, 0.18);
      headRef.current.rotation.z = Math.sin(state.time * 8) * (isBursting ? 0.05 : 0.012);
    }

    if (tailRef.current) {
      tailRef.current.rotation.z = -0.3 + Math.sin(state.time * (isBursting ? 18 : 3.5)) * 0.25;
    }

    // Articulated 12-segment Party-Horn Trunk!
    // Base starts on front-center-bottom of head so uncurling reveals mouth & clears both eyes
    let curX = 0.08;
    let curY = 1.98;
    const u = Math.min(1.25, state.uncurl);

    // Total trunk length expands from 1.25u (curled) up to 4.85u (3.88x!) like a party horn
    const totalLen = 1.25 + u * 2.95;
    const segStep = totalLen / TRUNK_SEGMENTS;

    // Angle convention: 0 = pointing right (+X), -PI/2 = straight down, +PI/2 = straight up
    // At calm (u=0): starts downward (-0.46PI) and curls positively upward into a sweet J-hook!
    // At shout/burst (u>=1): sweeps diagonally right-and-up (+0.16PI -> curving skyward!) like a party horn!
    const baseStartAngle = -Math.PI * 0.46 + Math.min(1, u) * (Math.PI * 0.62);
    const partyWhip =
      Math.sin(state.time * (isBursting ? 26 : 14)) *
      (0.05 + u * 0.12 + jitter * 0.06);

    let lastAngle = baseStartAngle;

    for (let i = 0; i < TRUNK_SEGMENTS; i += 1) {
      const t = i / (TRUNK_SEGMENTS - 1);
      // Curled hook decreases as trunk unrolls into a booming upward trumpet
      const curlAmount = Math.max(0, 1 - u * 0.92);
      const hookCurve = curlAmount * (t * t * 2.55);
      const trumpetLift = Math.min(1.2, u) * (t * 0.58);
      const wave = Math.sin(state.time * 18 - t * 4.5) * (u * 0.085);

      const angle = baseStartAngle + hookCurve + trumpetLift + partyWhip * t + wave;
      lastAngle = angle;

      const dx = Math.cos(angle) * segStep;
      const dy = Math.sin(angle) * segStep;
      const midX = curX + dx * 0.5;
      const midY = curY + dy * 0.5;

      const segGroup = trunkSegRefs.current[i];
      if (segGroup) {
        segGroup.position.set(midX, midY, 0.52 + i * 0.015);
        segGroup.rotation.z = angle - Math.PI * 0.5;
        // Slight taper from thick trunk base to nimble party-horn tip
        const widthScale = (1.16 - t * 0.36) * (1 + (isBursting ? Math.sin(state.time * 32 - i) * 0.06 : 0));
        const lenScale = Math.max(0.45, (segStep * 1.48) / 0.56);
        segGroup.scale.set(widthScale, lenScale, 1);
      }

      curX += dx;
      curY += dy;
    }

    // Flared pink-rimmed party-horn nozzle at the trunk tip!
    if (trunkTipRef.current) {
      trunkTipRef.current.position.set(curX, curY, 0.72);
      trunkTipRef.current.rotation.z = lastAngle - Math.PI * 0.5;
      const flare = 1 + u * 0.42 + (isBursting ? Math.sin(state.time * 38) * 0.16 : 0);
      trunkTipRef.current.scale.set(flare, 1 + u * 0.15, 1);
    }

    // Blast colorful hearts & confetti straight out of the trunk tip!
    state.blastCooldown -= dt;
    const tipDirX = Math.cos(lastAngle);
    const tipDirY = Math.sin(lastAngle);

    if (isBursting && state.blastCooldown <= 0) {
      spawnTrunkBlast(curX, curY, tipDirX, tipDirY, 5, 1.3);
      state.blastCooldown = 0.075;
    } else if (stretch > 0.5 && state.blastCooldown <= 0) {
      spawnTrunkBlast(curX, curY, tipDirX, tipDirY, 2, 0.95);
      state.blastCooldown = 0.14;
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
      p.vx *= 1 - Math.min(0.8, dt * 1.2);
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
    <group ref={rootRef} position={[0, -2.25, 0]}>
      {/* Ground flat shadow */}
      <mesh geometry={geometries.circle} position={[0, 0.02, -0.55]} scale={[1.85, 0.24, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Cute Tail */}
      <group ref={tailRef} position={[-1.28, 1.24, -0.26]} rotation={[0, 0, -0.3]}>
        <mesh geometry={geometries.tailStem} position={[0, -0.3, 0]}>
          <meshBasicMaterial color="#9799AA" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0, -0.62, 0.02]} scale={[0.13, 0.17, 1]}>
          <meshBasicMaterial color="#76788A" toneMapped={false} />
        </mesh>
      </group>

      {/* Back Stubby Legs */}
      <group position={[-0.86, 0.56, -0.28]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#9799AA" toneMapped={false} />
        </mesh>
      </group>
      <group position={[0.86, 0.56, -0.28]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#9799AA" toneMapped={false} />
        </mesh>
      </group>

      {/* Plump Lavender-Grey Body */}
      <group ref={bodyRef} position={[0, 1.24, 0]}>
        <mesh geometry={geometries.body}>
          <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
        </mesh>
        {/* Soft Belly Accent */}
        <mesh geometry={geometries.circle} position={[0, -0.18, 0.03]} scale={[0.86, 0.64, 1]}>
          <meshBasicMaterial color="#C2C4D1" toneMapped={false} />
        </mesh>
      </group>

      {/* Front Stubby Legs with Cute Toenails */}
      <group position={[-0.66, 0.52, 0.1]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.12, -0.42, 0.03]} scale={[0.08, 0.06, 1]}>
          <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.08, -0.42, 0.03]} scale={[0.08, 0.06, 1]}>
          <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
        </mesh>
      </group>
      <group position={[0.66, 0.52, 0.1]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[-0.08, -0.42, 0.03]} scale={[0.08, 0.06, 1]}>
          <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.12, -0.42, 0.03]} scale={[0.08, 0.06, 1]}>
          <meshBasicMaterial color="#E0E2EC" toneMapped={false} />
        </mesh>
      </group>

      {/* Elephant Head + Oversized Flapping Fan Ears + CartoonFaceRig */}
      <group ref={headRef} position={[0, 2.28, 0.18]}>
        {/* Left Oversized Ear (mirrored via negative X scale) */}
        <group ref={leftEarRef} position={[-0.74, 0.12, -0.14]} scale={[-1, 1, 1]}>
          <mesh geometry={geometries.earOuter}>
            <meshBasicMaterial color="#9A9CAE" side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.earInner} position={[0.12, -0.02, 0.02]}>
            <meshBasicMaterial color="#E5A9BC" side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>

        {/* Right Oversized Ear */}
        <group ref={rightEarRef} position={[0.74, 0.12, -0.14]}>
          <mesh geometry={geometries.earOuter}>
            <meshBasicMaterial color="#9A9CAE" side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.earInner} position={[0.12, -0.02, 0.02]}>
            <meshBasicMaterial color="#E5A9BC" side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        </group>

        {/* Rounded Lavender-Grey Head */}
        <mesh geometry={geometries.head}>
          <meshBasicMaterial color="#B2B4C2" toneMapped={false} />
        </mesh>

        {/* 4-Tier Hilarious Cartoon Face (mounted cleanly above trunk base) */}
        <CartoonFaceRig
          frameRef={frameRef}
          position={[0, 0.18, 0.16]}
          scale={1.06}
          eyeSpread={0.44}
          eyeY={0.18}
          mouthY={-0.46}
          cheekSpread={0.62}
          cheekY={-0.12}
          cheekColor="#E5889E"
        />
      </group>

      {/* Articulated 12-Segment Party-Horn Trunk */}
      <group>
        {Array.from({ length: TRUNK_SEGMENTS }, (_, idx) => (
          <group
            key={`trunk-seg-${idx}`}
            ref={(el) => {
              trunkSegRefs.current[idx] = el;
            }}
            position={[0, 2.0 - idx * 0.12, 0.52 + idx * 0.015]}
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

        {/* Flared Party-Horn Trunk Tip */}
        <group ref={trunkTipRef} position={[0.4, 1.0, 0.72]}>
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
  );
}
