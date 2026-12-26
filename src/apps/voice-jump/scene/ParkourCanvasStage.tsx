import { useEffect, useMemo, useRef, type JSX } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityTier } from '../../../config/screenPresets';
import { PanoramicCamera } from '../../../scene/PanoramicCamera';
import { useCockpitStore } from '../../../store/useCockpitStore';
import { AdaptiveQuality } from '../../../systems/performance/AdaptiveQuality';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { ChibiAnimalJumper } from '../actors/ChibiAnimalJumper';
import { PlayfulBlockMesh } from '../blocks/PlayfulBlockMesh';
import {
  sampleTutorialArcPoints,
  type ParkourFrameSnapshot,
} from '../parkourEngine';
import { computeJumpDistanceMeters } from '../types';

export interface ParkourCanvasStageProps {
  snapshotRef: { current: ParkourFrameSnapshot };
  confettiBurstRef: { current: { x: number; y: number; seq: number } };
  renderRevision?: number;
  onStageTap?: () => void;
}

const QUALITY_DPR_MAP: Record<QualityTier, [number, number]> = {
  high: [1, 2],
  medium: [1, 1.5],
  low: [1, 1],
};

const CONFETTI_POOL_SIZE = 36;
const CONFETTI_COLORS = [
  '#FFD426',
  '#FF6B8B',
  '#FFFFFF',
  '#4CE8B8',
  '#FF9B3D',
  '#B67BFF',
] as const;

interface ConfettiUnit {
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

function createCloudGeometry(): THREE.ShapeGeometry {
  const circles: readonly [number, number, number][] = [
    [-0.95, 0.34, 0.34],
    [-0.2, 0.54, 0.58],
    [0.54, 0.44, 0.46],
    [1.05, 0.3, 0.3],
  ];
  const minX = -1.3;
  const maxX = 1.36;
  const steps = 48;
  const shape = new THREE.Shape();
  shape.moveTo(minX, 0);
  shape.lineTo(maxX, 0);
  for (let i = 0; i <= steps; i += 1) {
    const x = maxX - (i / steps) * (maxX - minX);
    let maxY = 0.22;
    for (const [cx, cy, r] of circles) {
      const dx = x - cx;
      const under = r * r - dx * dx;
      if (under > 0) {
        maxY = Math.max(maxY, cy + Math.sqrt(under));
      }
    }
    shape.lineTo(x, maxY);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

function createHillStripGeometry(
  baseY: number,
  amp: number,
  freq: number,
  phase: number,
): THREE.ShapeGeometry {
  const span = 120;
  const shape = new THREE.Shape();
  shape.moveTo(-span, -18);
  const segs = 120;
  for (let i = 0; i <= segs; i += 1) {
    const x = -span + (i / segs) * span * 2;
    const y = baseY + Math.sin(x * freq + phase) * amp + Math.cos(x * freq * 1.7) * amp * 0.4;
    shape.lineTo(x, y);
  }
  shape.lineTo(span, -18);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

interface ParkourWorldProps {
  snapshotRef: { current: ParkourFrameSnapshot };
  confettiBurstRef: { current: { x: number; y: number; seq: number } };
  renderRevision: number;
}

function ParkourWorld({
  snapshotRef,
  confettiBurstRef,
  renderRevision: _renderRevision,
}: ParkourWorldProps): JSX.Element {
  const camera = useThree((state) => state.camera);

  const farHillsRef = useRef<THREE.Mesh>(null);
  const midHillsRef = useRef<THREE.Mesh>(null);
  const frontHillsRef = useRef<THREE.Mesh>(null);
  const cloudGroupRef = useRef<THREE.Group>(null);
  const tutorialDotRefs = useRef<(THREE.Mesh | null)[]>([]);
  const tutorialLandingRef = useRef<THREE.Mesh>(null);
  const confettiMeshRefs = useRef<(THREE.Mesh | null)[]>([]);

  const camStateRef = useRef({
    x: 2.8,
    y: 1.65,
    z: 11.5,
    lastConfettiSeq: 0,
    seed: 17,
  });

  const confettiPoolRef = useRef<ConfettiUnit[]>(
    Array.from({ length: CONFETTI_POOL_SIZE }, () => ({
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
  );

  const geoms = useMemo(() => {
    const farHill = createHillStripGeometry(-0.85, 0.72, 0.08, 0.4);
    const midHill = createHillStripGeometry(-1.65, 0.48, 0.11, 2.1);
    const frontHill = createHillStripGeometry(-2.15, 0.22, 0.14, 1.1);
    const cloud = createCloudGeometry();
    const dot = new THREE.CircleGeometry(0.11, 14);
    const landingRing = new THREE.RingGeometry(0.24, 0.34, 24);
    const confetti = new THREE.PlaneGeometry(0.28, 0.14);
    const postPole = new THREE.PlaneGeometry(0.08, 0.75);
    const postFlag = new THREE.PlaneGeometry(0.56, 0.28);
    return {
      farHill,
      midHill,
      frontHill,
      cloud,
      dot,
      landingRing,
      confetti,
      postPole,
      postFlag,
    };
  }, []);

  useEffect(() => {
    return () => {
      geoms.farHill.dispose();
      geoms.midHill.dispose();
      geoms.frontHill.dispose();
      geoms.cloud.dispose();
      geoms.dot.dispose();
      geoms.landingRing.dispose();
      geoms.confetti.dispose();
      geoms.postPole.dispose();
      geoms.postFlag.dispose();
    };
  }, [geoms]);

  const snap = snapshotRef.current;

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const curSnap = snapshotRef.current;
    const camState = camStateRef.current;

    // 1. Smoothly track dynamic leader camera target
    const lerp = Math.min(1, dt * 6.5);
    camState.x += (curSnap.camera.camX - camState.x) * lerp;
    camState.y += (curSnap.camera.camY - camState.y) * lerp;
    camState.z += (curSnap.camera.camZ - camState.z) * lerp;

    camera.position.set(camState.x, camState.y, camState.z);
    camera.rotation.set(0, 0, 0);

    // 2. Seamless parallax scrolling hills & clouds following camera X
    if (farHillsRef.current) {
      const shift = camState.x * 0.25;
      farHillsRef.current.position.set(camState.x - (shift % 24), 0, -9.0);
    }
    if (midHillsRef.current) {
      const shift = camState.x * 0.48;
      midHillsRef.current.position.set(camState.x - (shift % 20), 0, -6.5);
    }
    if (frontHillsRef.current) {
      const shift = camState.x * 0.78;
      frontHillsRef.current.position.set(camState.x - (shift % 18), 0, -3.5);
    }
    if (cloudGroupRef.current) {
      const shift = camState.x * 0.14;
      cloudGroupRef.current.position.set(camState.x - (shift % 28), 0, -10.5);
    }

    // 3. Tutorial dotted parabolic preview arc on Jumps #1–#2 while charging
    const tutorialRunner = curSnap.runners.find(
      (r) => r.alive && r.showTutorialGuide && r.state === 'charging',
    );
    if (tutorialRunner) {
      const dist = computeJumpDistanceMeters(tutorialRunner.chargeSec);
      const pts = sampleTutorialArcPoints(tutorialRunner.worldX, dist, 10);
      for (let i = 0; i < 11; i += 1) {
        const mesh = tutorialDotRefs.current[i];
        if (mesh && pts[i]) {
          mesh.visible = true;
          mesh.position.set(pts[i].x, pts[i].y + 0.18, 0.5);
        }
      }
      if (tutorialLandingRef.current) {
        tutorialLandingRef.current.visible = true;
        tutorialLandingRef.current.position.set(
          tutorialRunner.worldX + dist,
          0.08,
          0.52,
        );
      }
    } else {
      for (let i = 0; i < 11; i += 1) {
        const mesh = tutorialDotRefs.current[i];
        if (mesh) mesh.visible = false;
      }
      if (tutorialLandingRef.current) {
        tutorialLandingRef.current.visible = false;
      }
    }

    // 4. Zero-GC Confetti Pool
    const burst = confettiBurstRef.current;
    if (burst.seq !== camState.lastConfettiSeq) {
      camState.lastConfettiSeq = burst.seq;
      let spawned = 0;
      for (const p of confettiPoolRef.current) {
        if (!p.active && spawned < 18) {
          camState.seed = (camState.seed * 16807) % 2147483647;
          const r1 = (camState.seed - 1) / 2147483646;
          camState.seed = (camState.seed * 16807) % 2147483647;
          const r2 = (camState.seed - 1) / 2147483646;
          p.active = true;
          p.x = burst.x;
          p.y = burst.y + 0.7;
          p.vx = (r1 - 0.5) * 7.5;
          p.vy = 3.2 + r2 * 5.2;
          p.rot = r1 * Math.PI * 2;
          p.vRot = (r2 - 0.5) * 14;
          p.age = 0;
          p.life = 0.7 + r1 * 0.5;
          p.size = 0.7 + r2 * 0.7;
          spawned += 1;
        }
      }
    }

    for (let i = 0; i < CONFETTI_POOL_SIZE; i += 1) {
      const p = confettiPoolRef.current[i];
      const mesh = confettiMeshRefs.current[i];
      if (!mesh) continue;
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
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      mesh.visible = true;
      mesh.position.set(p.x, p.y, 1.4);
      mesh.rotation.z = p.rot;
      const scale = Math.max(0.01, p.size * (1 - p.age / p.life));
      mesh.scale.setScalar(scale);
    }
  });

  // Render window of blocks around leader so draw calls stay ultra-low even at 1000m+
  const minVisibleX = snap.camera.camX - 28;
  const maxVisibleX = snap.camera.camX + 34;
  const visibleBlocks = snap.blocks.filter(
    (b) => b.x >= minVisibleX && b.x <= maxVisibleX,
  );

  // Roadside meter milestone flags every 10m
  const firstMarker = Math.max(10, Math.floor(minVisibleX / 10) * 10);
  const meterMarkers: number[] = [];
  for (let m = firstMarker; m <= maxVisibleX; m += 10) {
    meterMarkers.push(m);
  }

  let leaderId = snap.runners[0]?.actorId ?? 'LOCAL';
  let bestX = -Infinity;
  for (const r of snap.runners) {
    if (r.alive && r.worldX > bestX) {
      bestX = r.worldX;
      leaderId = r.actorId;
    }
  }

  return (
    <group>
      {/* Drifting Flat White Clouds */}
      <group ref={cloudGroupRef} position={[0, 0, -10.5]}>
        {[-34, -20, -6, 8, 22, 36].map((cx, idx) => (
          <mesh
            key={idx}
            geometry={geoms.cloud}
            position={[cx, 3.8 + (idx % 2) * 1.35, 0]}
            scale={[1.35 + (idx % 3) * 0.2, 1.35 + (idx % 3) * 0.2, 1]}
          >
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* 3-Layer Rolling Lime Hills matching Decibel Zoo Cartoon Universe */}
      <mesh ref={farHillsRef} geometry={geoms.farHill} position={[0, 0, -9.0]}>
        <meshBasicMaterial color="#A8DC3B" toneMapped={false} />
      </mesh>
      <mesh ref={midHillsRef} geometry={geoms.midHill} position={[0, 0, -6.5]}>
        <meshBasicMaterial color="#88C417" toneMapped={false} />
      </mesh>
      <mesh ref={frontHillsRef} geometry={geoms.frontHill} position={[0, 0, -3.5]}>
        <meshBasicMaterial color="#73B512" toneMapped={false} />
      </mesh>

      {/* Roadside 10m Milestone Flags */}
      {meterMarkers.map((m) => (
        <group key={`flag-${m}`} position={[m, -1.8, -2.4]}>
          <mesh geometry={geoms.postPole} position={[0, 0.38, 0]}>
            <meshBasicMaterial color="#FBF8EE" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.postFlag} position={[0.26, 0.6, 0.01]}>
            <meshBasicMaterial color="#FF6B35" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Playful Cartoon Toy Blocks */}
      {visibleBlocks.map((block) => (
        <PlayfulBlockMesh key={block.index} block={block} />
      ))}

      {/* Tutorial Dotted Parabolic Guide (Jumps #1-#2 only) */}
      <group>
        {Array.from({ length: 11 }, (_, idx) => (
          <mesh
            key={`tdot-${idx}`}
            ref={(el) => {
              tutorialDotRefs.current[idx] = el;
            }}
            geometry={geoms.dot}
            visible={false}
          >
            <meshBasicMaterial color="#FFF8D6" transparent opacity={0.92} toneMapped={false} />
          </mesh>
        ))}
        <mesh
          ref={tutorialLandingRef}
          geometry={geoms.landingRing}
          scale={[1, 0.36, 1]}
          visible={false}
        >
          <meshBasicMaterial color="#FFD426" toneMapped={false} />
        </mesh>
      </group>

      {/* 1-4 Active Chibi Animal Jumpers */}
      {snap.runners.map((runner) => (
        <ChibiAnimalJumper
          key={runner.actorId}
          runner={runner}
          isLeader={runner.actorId === leaderId}
        />
      ))}

      {/* Zero-GC Confetti Pool */}
      <group>
        {Array.from({ length: CONFETTI_POOL_SIZE }, (_, idx) => (
          <mesh
            key={`cf-${idx}`}
            ref={(el) => {
              confettiMeshRefs.current[idx] = el;
            }}
            geometry={geoms.confetti}
            visible={false}
          >
            <meshBasicMaterial
              color={CONFETTI_COLORS[idx % CONFETTI_COLORS.length]}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function ParkourCanvasStage({
  snapshotRef,
  confettiBurstRef,
  renderRevision = 0,
  onStageTap,
}: ParkourCanvasStageProps): JSX.Element {
  const effectiveQuality = useCockpitStore((s) => s.effectiveQuality);
  const dpr = QUALITY_DPR_MAP[effectiveQuality];

  return (
    <div
      onPointerDown={onStageTap}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        backgroundColor: '#3CCBE0',
      }}
    >
      <Canvas
        flat
        shadows={false}
        dpr={dpr}
        camera={{ position: [2.8, 1.65, 11.5], fov: 45, near: 0.1, far: 140 }}
        gl={{
          antialias: effectiveQuality !== 'low',
          powerPreference: 'high-performance',
          alpha: false,
        }}
        onCreated={({ gl }) => {
          gl.setClearColor('#3CCBE0', 1);
        }}
        style={{ width: '100%', height: '100%', display: 'block' }}
      >
        <color attach="background" args={['#3CCBE0']} />
        <PanoramicCamera baseVerticalFovDeg={45} />
        <AdaptiveQuality />
        <ParkourWorld
          snapshotRef={snapshotRef}
          confettiBurstRef={confettiBurstRef}
          renderRevision={renderRevision}
        />
      </Canvas>
    </div>
  );
}
