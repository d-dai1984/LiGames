import {
  useCallback,
  useEffect,
  useRef,
  type JSX,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { QualityTier } from '../../../config/screenPresets';
import { PanoramicCamera } from '../../../scene/PanoramicCamera';
import { useCockpitStore } from '../../../store/useCockpitStore';
import { AdaptiveQuality } from '../../../systems/performance/AdaptiveQuality';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { ElephantActor } from '../animals/ElephantActor';
import { GiraffeActor } from '../animals/GiraffeActor';
import { MonkeyActor } from '../animals/MonkeyActor';
import { RabbitActor } from '../animals/RabbitActor';
import { FlatWorldBackdrop } from './FlatWorldBackdrop';

export type ZooAnimalId = 'giraffe' | 'rabbit' | 'elephant' | 'monkey';

export interface ZooStageFrameSnapshot {
  db: number;
  stretch: number;
  jitter: number;
  burstCharge: number;
  isBursting: boolean;
  tier: 'calm' | 'talk' | 'shout' | 'burst';
}

export interface ZooCanvasStageProps {
  animalId: ZooAnimalId;
  frameRef: { current: ZooStageFrameSnapshot };
  onTouchBoostChange?: (boost: number) => void;
}

const QUALITY_DPR_MAP: Record<QualityTier, [number, number]> = {
  high: [1, 2],
  medium: [1, 1.5],
  low: [1, 1],
};

const BASE_CAM_Y = 1.1;
const BASE_CAM_Z = 12.2;

interface StageCameraRigProps {
  animalId: ZooAnimalId;
  frameRef: { current: ZooStageFrameSnapshot };
}

function StageCameraRig({ animalId, frameRef }: StageCameraRigProps): null {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const rigRef = useRef({
    time: 0,
    camY: BASE_CAM_Y,
    camZ: BASE_CAM_Z,
    shakePower: 0,
  });

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = rigRef.current;
    state.time += dt;

    const aspect = size.width / Math.max(1, size.height);
    const isUltrawide = aspect > 2.2;
    const baseY = isUltrawide ? 0.92 : BASE_CAM_Y;
    const baseZ = isUltrawide ? BASE_CAM_Z + 2.2 : BASE_CAM_Z;

    const stretch = Math.max(0, Math.min(1.3, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));
    const isBursting = snap.isBursting;

    // Smooth upward & pull-back camera tracking so sky-high Giraffe face/ossicones
    // stay 100% visible below the top HUD/burst banner on both 16:9 and 32:9 screens
    let targetY = baseY;
    let targetZ = baseZ;

    if (animalId === 'giraffe') {
      targetY = baseY + stretch * 2.15 + (isBursting ? 0.55 : 0);
      targetZ = baseZ + stretch * 5.6 + (isBursting ? 2.6 : 0);
    } else if (animalId === 'rabbit') {
      targetY = baseY + stretch * 0.9 + (isBursting ? 0.55 : 0);
      targetZ = baseZ + stretch * 1.45 + (isBursting ? 0.9 : 0);
    } else if (animalId === 'elephant') {
      targetY = baseY + stretch * 0.55 + (isBursting ? 0.3 : 0);
      targetZ = baseZ + stretch * 1.2 + (isBursting ? 0.65 : 0);
    } else {
      targetY = baseY + stretch * 0.35 + (isBursting ? 0.3 : 0);
      targetZ = baseZ + stretch * 1.1 + (isBursting ? 0.75 : 0);
    }

    const trackLerp = Math.min(1, dt * 7.2);
    state.camY += (targetY - state.camY) * trackLerp;
    state.camZ += (targetZ - state.camZ) * trackLerp;

    // Fun comedic camera shake during shout & isBursting
    const targetShake = isBursting
      ? 0.22 + jitter * 0.08
      : snap.tier === 'shout'
        ? 0.07 + jitter * 0.06
        : 0;
    state.shakePower += (targetShake - state.shakePower) * Math.min(1, dt * 14);

    const shakeX =
      Math.sin(state.time * 43) * state.shakePower +
      Math.cos(state.time * 67) * state.shakePower * 0.45;
    const shakeY =
      Math.cos(state.time * 51) * state.shakePower * 0.8 +
      Math.sin(state.time * 73) * state.shakePower * 0.35;
    const shakeRoll = Math.sin(state.time * 39) * state.shakePower * 0.045;

    camera.position.set(shakeX, state.camY + shakeY, state.camZ);
    camera.rotation.set(0, 0, shakeRoll);
  });

  return null;
}

export function ZooCanvasStage({
  animalId,
  frameRef,
  onTouchBoostChange,
}: ZooCanvasStageProps): JSX.Element {
  const effectiveQuality = useCockpitStore((state) => state.effectiveQuality);
  const dpr = QUALITY_DPR_MAP[effectiveQuality];

  const containerRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const lastBoostRef = useRef(0);

  const emitTouchBoost = useCallback(
    (nextBoost: number) => {
      const clamped = Math.max(0, Math.min(1, nextBoost));
      if (Math.abs(clamped - lastBoostRef.current) > 0.004 || clamped === 0) {
        lastBoostRef.current = clamped;
        onTouchBoostChange?.(clamped);
      }
    },
    [onTouchBoostChange],
  );

  useEffect(() => {
    return () => {
      if (lastBoostRef.current !== 0) {
        lastBoostRef.current = 0;
        onTouchBoostChange?.(0);
      }
    };
  }, [onTouchBoostChange]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== null) {
        return;
      }
      activePointerIdRef.current = event.pointerId;
      startYRef.current = event.clientY;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or detached pointer events may not support capture
      }
      // Immediate tactile response on press so kids feel instant stretch feedback
      emitTouchBoost(0.24);
    },
    [emitTouchBoost],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }
      const rectHeight = containerRef.current?.clientHeight ?? 600;
      const dragSpan = Math.max(120, rectHeight * 0.36);
      const upwardDelta = startYRef.current - event.clientY;
      const normalized = 0.24 + (upwardDelta / dragSpan) * 0.76;
      emitTouchBoost(normalized);
    },
    [emitTouchBoost],
  );

  const handlePointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }
      activePointerIdRef.current = null;
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore if capture already released
      }
      emitTouchBoost(0);
    },
    [emitTouchBoost],
  );

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        cursor: 'grab',
        backgroundColor: '#3CCBE0',
      }}
    >
      <Canvas
        flat
        shadows={false}
        dpr={dpr}
        camera={{ position: [0, BASE_CAM_Y, BASE_CAM_Z], fov: 45, near: 0.1, far: 140 }}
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
        <StageCameraRig animalId={animalId} frameRef={frameRef} />

        <FlatWorldBackdrop frameRef={frameRef} />

        {animalId === 'giraffe' && <GiraffeActor frameRef={frameRef} />}
        {animalId === 'rabbit' && <RabbitActor frameRef={frameRef} />}
        {animalId === 'elephant' && <ElephantActor frameRef={frameRef} />}
        {animalId === 'monkey' && <MonkeyActor frameRef={frameRef} />}
      </Canvas>
    </div>
  );
}
