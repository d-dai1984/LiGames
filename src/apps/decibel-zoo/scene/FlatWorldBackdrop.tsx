import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import type { FaceRigFrameSnapshot } from './CartoonFaceRig';

export interface FlatWorldBackdropProps {
  frameRef: { current: FaceRigFrameSnapshot };
}

interface CloudSeed {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
  phase: number;
}

interface ConfettiParticle {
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

interface WaveRingState {
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
}

const HILL_HALF_SPAN = 72;
const CONFETTI_COUNT = 48;
const RING_COUNT = 6;

const CONFETTI_PALETTE = [
  '#FFD426',
  '#FF6B8B',
  '#FFFFFF',
  '#4CE8B8',
  '#FF9B3D',
  '#B67BFF',
] as const;

const CLOUD_SEEDS: readonly CloudSeed[] = [
  { x: -58, y: 5.2, z: -10.5, scale: 1.7, speed: 0.34, phase: 0.4 },
  { x: -44, y: 3.4, z: -10.2, scale: 1.35, speed: 0.42, phase: 1.7 },
  { x: -30, y: 4.5, z: -10.5, scale: 1.55, speed: 0.34, phase: 0.2 },
  { x: -21, y: 2.8, z: -10.1, scale: 1.05, speed: 0.48, phase: 1.1 },
  { x: -12.5, y: 5.2, z: -10.4, scale: 1.45, speed: 0.36, phase: 2.4 },
  { x: -5.2, y: 3.4, z: -9.8, scale: 0.95, speed: 0.52, phase: 3.0 },
  { x: 2.2, y: 5.6, z: -10.3, scale: 1.5, speed: 0.38, phase: 0.7 },
  { x: 9.5, y: 3.1, z: -9.7, scale: 1.0, speed: 0.5, phase: 1.9 },
  { x: 17.5, y: 4.9, z: -10.2, scale: 1.4, speed: 0.4, phase: 2.8 },
  { x: 26.5, y: 2.9, z: -9.9, scale: 1.1, speed: 0.46, phase: 4.1 },
  { x: 38.5, y: 5.3, z: -10.5, scale: 1.5, speed: 0.35, phase: 5.0 },
  { x: 52.0, y: 3.6, z: -10.3, scale: 1.4, speed: 0.41, phase: 2.1 },
  // High-altitude clouds visible when Giraffe rockets upward
  { x: -24, y: 8.6, z: -10.6, scale: 1.75, speed: 0.28, phase: 1.5 },
  { x: 16, y: 9.2, z: -10.6, scale: 1.7, speed: 0.3, phase: 3.7 },
  { x: -4, y: 11.0, z: -10.7, scale: 1.65, speed: 0.26, phase: 0.9 },
];

const MID_MEADOW_DOTS: readonly [number, number, number, string][] = [
  [-24, -1.35, 0.14, '#F6DF42'],
  [-17.5, -1.05, 0.12, '#BFE851'],
  [-11.2, -1.25, 0.15, '#F6DF42'],
  [-6.4, -0.95, 0.11, '#BFE851'],
  [-2.8, -1.15, 0.13, '#F6DF42'],
  [3.4, -1.05, 0.14, '#F6DF42'],
  [7.8, -1.3, 0.12, '#BFE851'],
  [13.5, -0.98, 0.15, '#F6DF42'],
  [19.8, -1.22, 0.13, '#BFE851'],
  [26.2, -1.1, 0.14, '#F6DF42'],
];

const FRONT_MEADOW_DOTS: readonly [number, number, number, string][] = [
  [-22, -2.55, 0.15, '#BFE851'],
  [-14.5, -2.35, 0.17, '#F6DF42'],
  [-8.6, -2.55, 0.14, '#BFE851'],
  [-4.2, -2.7, 0.16, '#F6DF42'],
  [4.8, -2.65, 0.16, '#F6DF42'],
  [9.4, -2.4, 0.15, '#BFE851'],
  [15.8, -2.6, 0.17, '#F6DF42'],
  [23.5, -2.45, 0.14, '#BFE851'],
];

function createHillGeometry(
  baseY: number,
  ampA: number,
  freqA: number,
  phaseA: number,
  ampB: number,
  freqB: number,
  phaseB: number,
): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const segments = 160;
  const bottomY = -38;

  shape.moveTo(-HILL_HALF_SPAN, bottomY);
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const x = -HILL_HALF_SPAN + t * HILL_HALF_SPAN * 2;
    const y =
      baseY +
      Math.sin(x * freqA + phaseA) * ampA +
      Math.cos(x * freqB + phaseB) * ampB;
    shape.lineTo(x, y);
  }
  shape.lineTo(HILL_HALF_SPAN, bottomY);
  shape.closePath();

  return new THREE.ShapeGeometry(shape, 1);
}

function createFlatCloudGeometry(): THREE.ShapeGeometry {
  // Pure non-self-intersecting upper envelope of 3 cartoon domes on a flat bottom
  // (faithful to the crisp puffy white clouds in the reference art)
  const circles: readonly [number, number, number][] = [
    [-0.98, 0.36, 0.36],
    [-0.22, 0.56, 0.62],
    [0.58, 0.48, 0.5],
    [1.12, 0.32, 0.32],
  ];

  const minX = -1.34;
  const maxX = 1.44;
  const steps = 64;
  const shape = new THREE.Shape();

  shape.moveTo(minX, 0);
  shape.lineTo(maxX, 0);

  // Right endcap rising cleanly from flat base to circle center height
  const rightCapSteps = 10;
  for (let i = 1; i <= rightCapSteps; i += 1) {
    const a = -Math.PI * 0.5 + (i / rightCapSteps) * (Math.PI * 0.5);
    shape.lineTo(1.12 + Math.cos(a) * 0.32, 0.32 + Math.sin(a) * 0.32);
  }

  // Monotonic right-to-left upper envelope across all 4 overlapping domes
  for (let i = 0; i <= steps; i += 1) {
    const x = maxX - (i / steps) * (maxX - minX);
    let maxY = 0.24;
    for (let k = 0; k < circles.length; k += 1) {
      const [cx, cy, r] = circles[k];
      const dx = x - cx;
      const under = r * r - dx * dx;
      if (under > 0) {
        const y = cy + Math.sqrt(under);
        if (y > maxY) {
          maxY = y;
        }
      }
    }
    shape.lineTo(x, maxY);
  }

  // Left endcap descending cleanly to flat base
  const leftCapSteps = 10;
  for (let i = 1; i <= leftCapSteps; i += 1) {
    const a = Math.PI + (i / leftCapSteps) * (Math.PI * 0.5);
    shape.lineTo(-0.98 + Math.cos(a) * 0.36, 0.36 + Math.sin(a) * 0.36);
  }

  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

function createTropicalFrondGeometry(length: number, width: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(
    -width * 0.85,
    length * 0.25,
    -width * 0.95,
    length * 0.78,
    0,
    length,
  );
  shape.bezierCurveTo(
    width * 0.95,
    length * 0.78,
    width * 0.85,
    length * 0.25,
    0,
    0,
  );
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 18);
}

function createStarConfettiGeometry(radius: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.46;
    const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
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

export function FlatWorldBackdrop({
  frameRef,
}: FlatWorldBackdropProps): JSX.Element {
  const camera = useThree((state) => state.camera);

  const cloudRefs = useRef<(THREE.Mesh | null)[]>([]);
  const hillGroupRef = useRef<THREE.Group>(null);
  const leftLeavesRef = useRef<THREE.Group>(null);
  const rightLeavesRef = useRef<THREE.Group>(null);
  const confettiRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const poolRef = useRef<{
    time: number;
    ringCooldown: number;
    confettiCooldown: number;
    wasBursting: boolean;
    seedCursor: number;
    cloudX: number[];
    confetti: ConfettiParticle[];
    rings: WaveRingState[];
  }>({
    time: 0,
    ringCooldown: 0,
    confettiCooldown: 0,
    wasBursting: false,
    seedCursor: 1,
    cloudX: CLOUD_SEEDS.map((c) => c.x),
    confetti: Array.from({ length: CONFETTI_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      rot: 0,
      vRot: 0,
      age: 0,
      life: 1,
      size: 0.2,
    })),
    rings: Array.from({ length: RING_COUNT }, () => ({
      active: false,
      age: 0,
      life: 1,
      maxScale: 5,
    })),
  });

  const geometries = useMemo(() => {
    const skyPlane = new THREE.PlaneGeometry(320, 220);
    const farHill = createHillGeometry(0.95, 0.68, 0.11, 0.5, 0.32, 0.22, 1.2);
    const midHill = createHillGeometry(-0.22, 0.52, 0.14, 2.1, 0.26, 0.27, 0.4);
    const frontHill = createHillGeometry(-1.12, 0.34, 0.16, 0.2, 0.18, 0.31, 2.7);
    const cloud = createFlatCloudGeometry();
    const dot = new THREE.CircleGeometry(1, 16);
    const leafTall = createTropicalFrondGeometry(2.6, 0.74);
    const leafWide = createTropicalFrondGeometry(2.05, 0.82);
    const leafVein = new THREE.PlaneGeometry(0.06, 1.85);
    const ring = new THREE.RingGeometry(0.84, 1.0, 44);
    const confettiCircle = new THREE.CircleGeometry(0.16, 14);
    const confettiPill = new THREE.PlaneGeometry(0.32, 0.16);
    const confettiStar = createStarConfettiGeometry(0.2);

    return {
      skyPlane,
      farHill,
      midHill,
      frontHill,
      cloud,
      dot,
      leafTall,
      leafWide,
      leafVein,
      ring,
      confettiCircle,
      confettiPill,
      confettiStar,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.skyPlane.dispose();
      geometries.farHill.dispose();
      geometries.midHill.dispose();
      geometries.frontHill.dispose();
      geometries.cloud.dispose();
      geometries.dot.dispose();
      geometries.leafTall.dispose();
      geometries.leafWide.dispose();
      geometries.leafVein.dispose();
      geometries.ring.dispose();
      geometries.confettiCircle.dispose();
      geometries.confettiPill.dispose();
      geometries.confettiStar.dispose();
    };
  }, [geometries]);

  const nextPseudoRandom = (): number => {
    const state = poolRef.current;
    state.seedCursor = (state.seedCursor * 16807) % 2147483647;
    return (state.seedCursor - 1) / 2147483646;
  };

  const spawnConfettiBatch = (count: number, power: number): void => {
    const particles = poolRef.current.confetti;
    let spawned = 0;
    for (let i = 0; i < particles.length && spawned < count; i += 1) {
      const p = particles[i];
      if (!p.active) {
        const angle = (nextPseudoRandom() * 0.88 + 0.06) * Math.PI;
        const speed = (4.2 + nextPseudoRandom() * 6.5) * power;
        p.active = true;
        p.x = (nextPseudoRandom() - 0.5) * 1.8;
        p.y = 0.8 + nextPseudoRandom() * 1.8;
        p.vx = Math.cos(angle) * speed * (nextPseudoRandom() > 0.5 ? 1 : -1) * 1.05;
        p.vy = Math.abs(Math.sin(angle)) * speed + 2.2;
        p.rot = nextPseudoRandom() * Math.PI * 2;
        p.vRot = (nextPseudoRandom() - 0.5) * 14;
        p.age = 0;
        p.life = 0.85 + nextPseudoRandom() * 0.75;
        p.size = 0.75 + nextPseudoRandom() * 0.85;
        spawned += 1;
      }
    }
  };

  const spawnSoundRing = (maxScale: number, life: number): void => {
    const rings = poolRef.current.rings;
    for (let i = 0; i < rings.length; i += 1) {
      const ring = rings[i];
      if (!ring.active) {
        ring.active = true;
        ring.age = 0;
        ring.life = life;
        ring.maxScale = maxScale;
        break;
      }
    }
  };

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const pool = poolRef.current;
    pool.time += dt;

    const stretch = Math.max(0, Math.min(1.5, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));
    const activeEgg = snap.egg?.activeEgg ?? null;
    const isDisco = activeEgg === 'three-finger-disco';
    const isSneezeBlast =
      activeEgg === 'sneeze-blast' && snap.egg?.eggPhase === 'active';
    const isBursting = snap.isBursting;
    const isLoud =
      snap.tier === 'shout' ||
      snap.tier === 'burst' ||
      isBursting ||
      isDisco ||
      isSneezeBlast;

    // 1. Drift puffy flat white clouds seamlessly across panoramic sky
    const windBoost = 1 + stretch * 1.4 + (isBursting ? 1.8 : 0);
    for (let i = 0; i < CLOUD_SEEDS.length; i += 1) {
      const seed = CLOUD_SEEDS[i];
      let cx = pool.cloudX[i] + seed.speed * windBoost * dt;
      if (cx > HILL_HALF_SPAN + 4) {
        cx = -HILL_HALF_SPAN - 4;
      }
      pool.cloudX[i] = cx;
      const mesh = cloudRefs.current[i];
      if (mesh) {
        const bob = Math.sin(pool.time * 0.85 + seed.phase) * 0.14;
        mesh.position.set(cx, seed.y + bob, seed.z);
      }
    }

    // 2. Subtle elastic hill bounce during shout/burst
    if (hillGroupRef.current) {
      const bounce = isBursting
        ? 1 + Math.sin(pool.time * 20) * 0.018
        : 1 + stretch * 0.008;
      hillGroupRef.current.scale.set(1, bounce, 1);
    }

    // 3. Dynamically anchor swaying tropical corner leaves to bottom viewport edges (16:9 -> 32:9 Hor+)
    let edgeHalfW = 7.4;
    let bottomY = -3.55;
    let leafScale = 1.0;
    if (camera instanceof THREE.PerspectiveCamera) {
      const distToLeaves = Math.max(0.8, camera.position.z - 2.25);
      const halfH = distToLeaves * Math.tan((camera.fov * Math.PI) / 360);
      edgeHalfW = Math.min(58, halfH * camera.aspect);
      // Keep leaves compact in both close-up big-face and narrow portrait viewports
      const refSpan = Math.min(halfH, halfH * camera.aspect * 1.15);
      leafScale = Math.max(0.38, Math.min(1.85, refSpan / 4.8));
      bottomY = camera.position.y - halfH - 0.18 * leafScale;
    }

    const soundWaveSway =
      Math.sin(pool.time * (isLoud ? 16 : 2.1)) *
      (0.06 + stretch * 0.14 + (isBursting ? 0.16 : 0) + jitter * 0.05);

    if (leftLeavesRef.current) {
      leftLeavesRef.current.position.set(-edgeHalfW + 0.1 * leafScale, bottomY, 2.25);
      leftLeavesRef.current.scale.setScalar(leafScale);
      leftLeavesRef.current.rotation.z = -0.14 + soundWaveSway;
    }
    if (rightLeavesRef.current) {
      rightLeavesRef.current.position.set(edgeHalfW - 0.1 * leafScale, bottomY, 2.25);
      rightLeavesRef.current.scale.setScalar(leafScale);
      rightLeavesRef.current.rotation.z = 0.14 - soundWaveSway * 1.05;
    }

    // 4. Expanding soundwave rings pool (zero GC)
    pool.ringCooldown -= dt;
    if ((isBursting || isDisco || isSneezeBlast) && pool.ringCooldown <= 0) {
      spawnSoundRing(8.8, 0.72);
      pool.ringCooldown = 0.18;
    } else if (snap.tier === 'shout' && pool.ringCooldown <= 0) {
      spawnSoundRing(6.4, 0.82);
      pool.ringCooldown = 0.3;
    } else if (snap.tier === 'talk' && stretch > 0.25 && pool.ringCooldown <= 0) {
      spawnSoundRing(4.2, 0.9);
      pool.ringCooldown = 0.55;
    }

    for (let i = 0; i < RING_COUNT; i += 1) {
      const ring = pool.rings[i];
      const mesh = ringRefs.current[i];
      const mat = ringMatRefs.current[i];
      if (!mesh || !mat) {
        continue;
      }
      if (!ring.active) {
        mesh.visible = false;
        continue;
      }
      ring.age += dt;
      if (ring.age >= ring.life) {
        ring.active = false;
        mesh.visible = false;
        continue;
      }
      const progress = ring.age / ring.life;
      const eased = 1 - (1 - progress) * (1 - progress);
      const radiusScale = 0.7 + eased * ring.maxScale;
      mesh.visible = true;
      mesh.scale.set(radiusScale, radiusScale, 1);
      mat.opacity = (1 - progress) * (isBursting ? 0.62 : 0.42);
    }

    // 5. Flat colorful confetti explosion pool (zero GC)
    pool.confettiCooldown -= dt;
    const isParty = isBursting || isDisco || isSneezeBlast;
    if (isParty && !pool.wasBursting) {
      spawnConfettiBatch(26, 1.35);
      pool.confettiCooldown = 0.14;
    } else if (isParty && pool.confettiCooldown <= 0) {
      spawnConfettiBatch(10, 1.15);
      pool.confettiCooldown = 0.16;
    } else if (snap.tier === 'shout' && pool.confettiCooldown <= 0) {
      spawnConfettiBatch(4, 0.85);
      pool.confettiCooldown = 0.24;
    }
    pool.wasBursting = isParty;

    for (let i = 0; i < CONFETTI_COUNT; i += 1) {
      const p = pool.confetti[i];
      const mesh = confettiRefs.current[i];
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
      p.vy -= 11.5 * dt;
      p.vx *= 1 - Math.min(0.9, dt * 1.4);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      const t = p.age / p.life;
      const popScale = t < 0.12 ? t / 0.12 : 1 - Math.max(0, (t - 0.65) / 0.35);
      mesh.visible = true;
      mesh.position.set(p.x, p.y, 1.8 + (i % 5) * 0.02);
      mesh.rotation.z = p.rot;
      mesh.scale.setScalar(Math.max(0.001, p.size * popScale));
    }
  });

  return (
    <group>
      {/* Pure Flat Sky Cyan Backdrop Plane (paired with scene.background in ZooCanvasStage) */}
      <mesh geometry={geometries.skyPlane} position={[0, 12, -13.5]}>
        <meshBasicMaterial color="#3CCBE0" toneMapped={false} />
      </mesh>

      {/* Puffy Drifting Flat White Clouds */}
      <group>
        {CLOUD_SEEDS.map((cloud, index) => (
          <mesh
            key={`cloud-${index}`}
            ref={(el) => {
              cloudRefs.current[index] = el;
            }}
            geometry={geometries.cloud}
            position={[cloud.x, cloud.y, cloud.z]}
            scale={[cloud.scale, cloud.scale, 1]}
          >
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* 3 Wide Layered Rolling Grass Hills (span [-38, +38] for 32:9 panoramic screens) */}
      <group ref={hillGroupRef}>
        {/* Far Hill */}
        <mesh geometry={geometries.farHill} position={[0, 0, -8.0]}>
          <meshBasicMaterial color="#A8DC3B" toneMapped={false} />
        </mesh>

        {/* Mid Hill + Meadow Accent Dots */}
        <mesh geometry={geometries.midHill} position={[0, 0, -6.0]}>
          <meshBasicMaterial color="#88C417" toneMapped={false} />
        </mesh>
        {MID_MEADOW_DOTS.map(([x, y, r, color], idx) => (
          <mesh
            key={`mid-dot-${idx}`}
            geometry={geometries.dot}
            position={[x, y, -5.75]}
            scale={[r, r, 1]}
          >
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        ))}

        {/* Front Hill + Meadow Accent Dots */}
        <mesh geometry={geometries.frontHill} position={[0, 0, -3.6]}>
          <meshBasicMaterial color="#73B512" toneMapped={false} />
        </mesh>
        {FRONT_MEADOW_DOTS.map(([x, y, r, color], idx) => (
          <mesh
            key={`front-dot-${idx}`}
            geometry={geometries.dot}
            position={[x, y, -3.35]}
            scale={[r, r, 1]}
          >
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* Pre-allocated Zero-GC Expanding Soundwave Rings */}
      <group position={[0, 0.3, -4.2]}>
        {Array.from({ length: RING_COUNT }, (_, idx) => (
          <mesh
            key={`wave-ring-${idx}`}
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            geometry={geometries.ring}
            position={[0, 0, idx * 0.015]}
            visible={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                ringMatRefs.current[idx] = el;
              }}
              color={idx % 2 === 0 ? '#FFFFFF' : '#FFE866'}
              transparent
              opacity={0.45}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Pre-allocated Zero-GC Flat Colorful Confetti Pool */}
      <group>
        {Array.from({ length: CONFETTI_COUNT }, (_, idx) => {
          const shapeType = idx % 3;
          const geom =
            shapeType === 0
              ? geometries.confettiStar
              : shapeType === 1
                ? geometries.confettiCircle
                : geometries.confettiPill;
          const color = CONFETTI_PALETTE[idx % CONFETTI_PALETTE.length];
          return (
            <mesh
              key={`confetti-${idx}`}
              ref={(el) => {
                confettiRefs.current[idx] = el;
              }}
              geometry={geom}
              visible={false}
            >
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
          );
        })}
      </group>

      {/* Swaying Tropical Corner Leaves — Bottom-Left Cluster */}
      <group ref={leftLeavesRef} position={[-7.2, -3.55, 2.55]}>
        <mesh geometry={geometries.leafTall} position={[-0.25, -0.1, -0.08]} rotation={[0, 0, -0.12]}>
          <meshBasicMaterial color="#3E6B08" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafTall} position={[0.18, -0.22, 0.0]} rotation={[0, 0, -0.58]}>
          <meshBasicMaterial color="#4E820B" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafVein} position={[0.66, 0.64, 0.03]} rotation={[0, 0, -0.58]}>
          <meshBasicMaterial color="#619917" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafWide} position={[0.55, -0.35, 0.08]} rotation={[0, 0, -1.04]}>
          <meshBasicMaterial color="#3E6B08" toneMapped={false} />
        </mesh>
      </group>

      {/* Swaying Tropical Corner Leaves — Bottom-Right Cluster */}
      <group ref={rightLeavesRef} position={[7.2, -3.55, 2.55]}>
        <mesh geometry={geometries.leafTall} position={[0.25, -0.1, -0.08]} rotation={[0, 0, 0.12]}>
          <meshBasicMaterial color="#3E6B08" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafTall} position={[-0.18, -0.22, 0.0]} rotation={[0, 0, 0.58]}>
          <meshBasicMaterial color="#4E820B" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafVein} position={[-0.66, 0.64, 0.03]} rotation={[0, 0, 0.58]}>
          <meshBasicMaterial color="#619917" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.leafWide} position={[-0.55, -0.35, 0.08]} rotation={[0, 0, 1.04]}>
          <meshBasicMaterial color="#3E6B08" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
