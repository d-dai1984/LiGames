import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityTier } from '../../../config/screenPresets';
import { PanoramicCamera } from '../../../scene/PanoramicCamera';
import { useCockpitStore } from '../../../store/useCockpitStore';
import { AdaptiveQuality } from '../../../systems/performance/AdaptiveQuality';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { ElephantActor } from '../animals/ElephantActor';
import { GiraffeActor } from '../animals/GiraffeActor';
import { MarmotActor } from '../animals/MarmotActor';
import { MonkeyActor } from '../animals/MonkeyActor';
import { RabbitActor } from '../animals/RabbitActor';
import {
  createEmptyEasterEggFrame,
  EasterEggController,
} from '../easterEggEngine';
import { ZooSpringEngine } from '../springEngine';
import {
  type AnimalEasterEggFrame,
  type EasterEggId,
  type EscalationLevel,
  type ExpressionTier,
  type FaceRigFrameSnapshot,
} from './CartoonFaceRig';
import { FlatWorldBackdrop } from './FlatWorldBackdrop';

export type { AnimalEasterEggFrame, EasterEggId, EscalationLevel, ExpressionTier };

export type ZooAnimalId =
  | 'marmot'
  | 'giraffe'
  | 'rabbit'
  | 'elephant'
  | 'monkey';

export type ChorusMode = 'auto' | 'trio' | 'solo';

export interface ZooStageFrameSnapshot extends FaceRigFrameSnapshot {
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

export interface ZooCanvasStageProps {
  animalId: ZooAnimalId;
  frameRef: { current: ZooStageFrameSnapshot };
  chorusMode?: ChorusMode;
  onTouchBoostChange?: (boost: number) => void;
  onEasterEggDiscover?: (eggId: EasterEggId) => void;
  onComicBubbleChange?: (text: string | null) => void;
}

const QUALITY_DPR_MAP: Record<QualityTier, [number, number]> = {
  high: [1, 2],
  medium: [1, 1.5],
  low: [1, 1],
};

const ANIMAL_RING: readonly ZooAnimalId[] = [
  'marmot',
  'giraffe',
  'rabbit',
  'elephant',
  'monkey',
];

const CLOSEUP_CAM_Y = 2.0;
const CLOSEUP_CAM_Z = 4.65;
const TRIO_ASPECT_THRESHOLD = 2.25;

function getTrioAnimals(lead: ZooAnimalId): [ZooAnimalId, ZooAnimalId, ZooAnimalId] {
  const idx = ANIMAL_RING.indexOf(lead);
  const safeIdx = idx >= 0 ? idx : 0;
  const left = ANIMAL_RING[(safeIdx + ANIMAL_RING.length - 1) % ANIMAL_RING.length];
  const right = ANIMAL_RING[(safeIdx + 1) % ANIMAL_RING.length];
  return [left, lead, right];
}

function createInitialSlotSnapshot(): ZooStageFrameSnapshot {
  return {
    db: 30,
    stretch: 0,
    jitter: 0,
    burstCharge: 0,
    isBursting: false,
    tier: 'calm',
    tauntIntensity: 0,
    escalationLevel: 0,
    tauntBubbleText: null,
    egg: createEmptyEasterEggFrame(),
  };
}

function resolveSnapshotLevel(snap: ZooStageFrameSnapshot): EscalationLevel {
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

function isFullBodyEgg(egg: AnimalEasterEggFrame | undefined): boolean {
  if (!egg || !egg.activeEgg) {
    return false;
  }
  if (
    egg.activeEgg === 'tickle-laugh' ||
    egg.activeEgg === 'three-finger-disco'
  ) {
    return true;
  }
  if (egg.activeEgg === 'boop-boing' && egg.eggPhase === 'active') {
    return true;
  }
  return false;
}

function renderAnimalById(
  id: ZooAnimalId,
  slotFrameRef: { current: ZooStageFrameSnapshot },
): JSX.Element {
  switch (id) {
    case 'marmot':
      return <MarmotActor frameRef={slotFrameRef} />;
    case 'giraffe':
      return <GiraffeActor frameRef={slotFrameRef} />;
    case 'rabbit':
      return <RabbitActor frameRef={slotFrameRef} />;
    case 'elephant':
      return <ElephantActor frameRef={slotFrameRef} />;
    case 'monkey':
      return <MonkeyActor frameRef={slotFrameRef} />;
  }
}

interface StageDirectorProps {
  leadAnimalId: ZooAnimalId;
  leftAnimalId: ZooAnimalId;
  rightAnimalId: ZooAnimalId;
  isTrio: boolean;
  frameRef: { current: ZooStageFrameSnapshot };
  slotControllers: readonly [
    EasterEggController,
    EasterEggController,
    EasterEggController,
  ];
  slotFrames: readonly [
    { current: ZooStageFrameSnapshot },
    { current: ZooStageFrameSnapshot },
    { current: ZooStageFrameSnapshot },
  ];
  slotTouchBoostsRef: { current: [number, number, number] };
  onComicBubbleChangeRef: { current: ((text: string | null) => void) | undefined };
}

function StageDirector({
  leadAnimalId,
  leftAnimalId,
  rightAnimalId,
  isTrio,
  frameRef,
  slotControllers,
  slotFrames,
  slotTouchBoostsRef,
  onComicBubbleChangeRef,
}: StageDirectorProps): JSX.Element {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  const leftSlotGroupRef = useRef<THREE.Group>(null);
  const rightSlotGroupRef = useRef<THREE.Group>(null);
  const lastBubbleRef = useRef<string | null>(null);

  // Independent ZooSpringEngines for left & right panoramic companions so every
  // animal reacts strictly according to its OWN vocal wakeDb / burstDb threshold!
  const companionEngines = useMemo(
    () => ({
      left: new ZooSpringEngine(leftAnimalId),
      right: new ZooSpringEngine(rightAnimalId),
    }),
    // Initialize once; animal switches synced via setAnimal below
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    companionEngines.left.setAnimal(leftAnimalId);
    companionEngines.right.setAnimal(rightAnimalId);
  }, [companionEngines, leftAnimalId, rightAnimalId]);

  const rigRef = useRef({
    time: 0,
    camY: CLOSEUP_CAM_Y,
    camZ: CLOSEUP_CAM_Z,
    shakePower: 0,
    prevLeadBursting: false,
    prevLeadManualTaunt: false,
    initialized: false,
    lastIsPortrait: false,
  });

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const baseSnap = frameRef.current;
    const state = rigRef.current;
    state.time += dt;

    // 1. Step all active slot EasterEggControllers (0 = left, 1 = lead center, 2 = right)
    const leadEgg = slotControllers[1].step(dt, baseSnap.db);
    const leftEgg = isTrio ? slotControllers[0].step(dt, baseSnap.db) : createEmptyEasterEggFrame();
    const rightEgg = isTrio ? slotControllers[2].step(dt, baseSnap.db) : createEmptyEasterEggFrame();

    // Sync center lead slot frame directly from parent spring engine snapshot (zero GC)
    const leadFrame = slotFrames[1].current;
    leadFrame.db = baseSnap.db;
    leadFrame.stretch = baseSnap.stretch;
    leadFrame.jitter = baseSnap.jitter;
    leadFrame.burstCharge = baseSnap.burstCharge;
    leadFrame.isBursting = baseSnap.isBursting;
    leadFrame.tier = baseSnap.tier;
    leadFrame.tauntIntensity = baseSnap.tauntIntensity ?? 0;
    leadFrame.escalationLevel = resolveSnapshotLevel(baseSnap);
    leadFrame.tauntBubbleText = baseSnap.tauntBubbleText ?? null;
    leadFrame.egg = leadEgg;

    // Also attach leadEgg onto parent frameRef so Backdrop can react cleanly
    baseSnap.egg = leadEgg;

    // 2. Step independent left & right companion ZooSpringEngines using live dB & per-slot touch!
    const isManualBurstStart =
      baseSnap.isBursting && !state.prevLeadBursting && baseSnap.db < 72;
    const isManualTauntStart =
      baseSnap.tier === 'taunt' &&
      !state.prevLeadManualTaunt &&
      baseSnap.db < 44;
    state.prevLeadBursting = baseSnap.isBursting;
    state.prevLeadManualTaunt = baseSnap.tier === 'taunt' && baseSnap.db < 44;

    if (isTrio) {
      if (isManualBurstStart) {
        companionEngines.left.triggerManualBurst();
        companionEngines.right.triggerManualBurst();
      } else if (isManualTauntStart) {
        companionEngines.left.triggerManualTaunt();
        companionEngines.right.triggerManualTaunt();
      }

      const leftOut = companionEngines.left.step({
        db: baseSnap.db,
        touchBoost: slotTouchBoostsRef.current[0],
        dt,
      });
      const rightOut = companionEngines.right.step({
        db: baseSnap.db,
        touchBoost: slotTouchBoostsRef.current[2],
        dt,
      });

      const leftFrame = slotFrames[0].current;
      leftFrame.db = leftOut.db;
      leftFrame.stretch = leftOut.stretch;
      leftFrame.jitter = leftOut.jitter;
      leftFrame.burstCharge = leftOut.burstCharge;
      leftFrame.isBursting = leftOut.isBursting;
      leftFrame.tier = leftOut.tier;
      leftFrame.tauntIntensity = leftOut.tauntIntensity;
      leftFrame.escalationLevel = leftOut.escalationLevel;
      leftFrame.tauntBubbleText = leftOut.tauntBubbleText;
      leftFrame.egg = leftEgg;

      const rightFrame = slotFrames[2].current;
      rightFrame.db = rightOut.db;
      rightFrame.stretch = rightOut.stretch;
      rightFrame.jitter = rightOut.jitter;
      rightFrame.burstCharge = rightOut.burstCharge;
      rightFrame.isBursting = rightOut.isBursting;
      rightFrame.tier = rightOut.tier;
      rightFrame.tauntIntensity = rightOut.tauntIntensity;
      rightFrame.escalationLevel = rightOut.escalationLevel;
      rightFrame.tauntBubbleText = rightOut.tauntBubbleText;
      rightFrame.egg = rightEgg;
    }

    // 3. Emit comic bubble text (easter egg bubble takes priority, then smug taunt bubble)
    const eggBubble =
      leadEgg.comicBubbleText ??
      (isTrio ? (leftEgg.comicBubbleText ?? rightEgg.comicBubbleText) : null);
    const tauntBubble =
      leadFrame.tauntBubbleText ??
      (isTrio
        ? (slotFrames[0].current.tauntBubbleText ??
            slotFrames[2].current.tauntBubbleText ??
            null)
        : null);
    const activeBubble = eggBubble ?? tauntBubble ?? null;

    if (activeBubble !== lastBubbleRef.current) {
      lastBubbleRef.current = activeBubble;
      onComicBubbleChangeRef.current?.(activeBubble);
    }

    // 4. Wave 4 Portrait-Aware & Wave 3 Progressive Close-Up <-> Taunt <-> Lv.1..Lv.4 Camera Rig
    const aspect = size.width / Math.max(1, size.height);
    const isPortrait = aspect < 0.95;
    const isUltrawide = aspect >= TRIO_ASPECT_THRESHOLD;
    const tanHalfVFov =
      camera instanceof THREE.PerspectiveCamera
        ? Math.tan((camera.fov * Math.PI) / 360)
        : Math.tan((45 * Math.PI) / 360);
    const tanHalfHFov = Math.max(0.18, tanHalfVFov * aspect);

    const leadLevel = leadFrame.escalationLevel ?? 0;
    const leftLevel = isTrio ? (slotFrames[0].current.escalationLevel ?? 0) : 0;
    const rightLevel = isTrio ? (slotFrames[2].current.escalationLevel ?? 0) : 0;
    const maxLevel: EscalationLevel = Math.max(
      leadLevel,
      leftLevel,
      rightLevel,
    ) as EscalationLevel;

    const anyBursting =
      leadFrame.isBursting ||
      (isTrio &&
        (slotFrames[0].current.isBursting || slotFrames[2].current.isBursting));
    const anyTaunting =
      leadFrame.tier === 'taunt' ||
      (leadFrame.tauntIntensity ?? 0) > 0.12 ||
      (isTrio &&
        (slotFrames[0].current.tier === 'taunt' ||
          slotFrames[2].current.tier === 'taunt'));
    const anyFullBodyEgg =
      isFullBodyEgg(leadEgg) ||
      (isTrio && (isFullBodyEgg(leftEgg) || isFullBodyEgg(rightEgg)));

    const hasTallGiraffe =
      leadAnimalId === 'giraffe' ||
      (isTrio && (leftAnimalId === 'giraffe' || rightAnimalId === 'giraffe'));

    const jitter = Math.max(0, Math.min(2, baseSnap.jitter));

    let targetZ: number;
    let targetY: number;

    if (isPortrait) {
      // Portrait phone framing: solve Z from horizontal FOV so big chibi face fills ~81% width unclipped
      const baseCloseZ = isTrio
        ? Math.max(10.5, 5.35 / tanHalfHFov)
        : Math.max(CLOSEUP_CAM_Z, 1.72 / tanHalfHFov);
      const baseCloseY = 1.98;

      targetZ = baseCloseZ;
      targetY = baseCloseY;

      if (anyBursting || maxLevel === 4 || anyFullBodyEgg) {
        const desiredHalfW = isTrio ? 6.4 : 3.95;
        targetZ =
          Math.max(14.8, desiredHalfW / tanHalfHFov) +
          (hasTallGiraffe && anyBursting ? 3.2 : 0);
        targetY = hasTallGiraffe && anyBursting ? 2.55 : 1.75;
      } else if (maxLevel === 3) {
        targetZ = baseCloseZ * 1.56 + (hasTallGiraffe ? 2.2 : 0);
        targetY = baseCloseY + (hasTallGiraffe ? 0.45 : -0.1);
      } else if (maxLevel === 2) {
        targetZ = baseCloseZ * 1.24 + (hasTallGiraffe ? 0.8 : 0);
        targetY = baseCloseY + (hasTallGiraffe ? 0.15 : -0.04);
      } else if (maxLevel === 1) {
        targetZ = baseCloseZ;
        targetY = baseCloseY;
      } else if (anyTaunting) {
        targetZ = Math.max(CLOSEUP_CAM_Z, baseCloseZ * 0.94);
        targetY = baseCloseY + 0.02;
      }
    } else {
      // Car 16:9, 32:9 panoramic, and phone landscape framing (preserved exactly)
      const baseCloseZ = isUltrawide
        ? 5.45
        : isTrio
          ? 7.35
          : CLOSEUP_CAM_Z;
      const baseCloseY = isUltrawide ? 2.16 : CLOSEUP_CAM_Y;

      targetZ = baseCloseZ;
      targetY = baseCloseY;

      if (anyBursting || maxLevel === 4 || anyFullBodyEgg) {
        const burstExtraZ = hasTallGiraffe && anyBursting ? 3.2 : 0;
        const ultrawideExtraZ = isUltrawide ? 1.4 : 0;
        targetZ = 13.4 + burstExtraZ + ultrawideExtraZ;
        targetY = hasTallGiraffe && anyBursting ? 2.45 : isUltrawide ? 1.55 : 1.75;
      } else if (maxLevel === 3) {
        const giraffeExtra = hasTallGiraffe ? 2.2 : 0;
        targetZ = baseCloseZ + 3.0 + giraffeExtra;
        targetY = baseCloseY + (hasTallGiraffe ? 0.45 : -0.1);
      } else if (maxLevel === 2) {
        const giraffeExtra = hasTallGiraffe ? 0.7 : 0;
        targetZ = baseCloseZ + 1.35 + giraffeExtra;
        targetY = baseCloseY + (hasTallGiraffe ? 0.15 : -0.04);
      } else if (maxLevel === 1) {
        targetZ = baseCloseZ;
        targetY = baseCloseY;
      } else if (anyTaunting) {
        targetZ = Math.max(4.15, baseCloseZ - 0.22);
        targetY = baseCloseY + 0.02;
      }
    }

    if (!state.initialized || state.lastIsPortrait !== isPortrait) {
      state.initialized = true;
      state.lastIsPortrait = isPortrait;
      state.camY = targetY;
      state.camZ = targetZ;
    } else {
      const isZoomingOut = targetZ > state.camZ;
      const zoomRate = isZoomingOut ? 8.6 : 4.8;
      const trackLerp = Math.min(1, dt * zoomRate);
      state.camY += (targetY - state.camY) * trackLerp;
      state.camZ += (targetZ - state.camZ) * trackLerp;
    }

    // 5. Dynamically space left & right companions in Trio Chorus so they never collide
    if (isTrio && leftSlotGroupRef.current && rightSlotGroupRef.current) {
      let visibleHalfW = state.camZ * 0.4142 * aspect;
      if (camera instanceof THREE.PerspectiveCamera) {
        visibleHalfW =
          state.camZ * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
      }
      const desiredWing = state.camZ * 0.78;
      const safeWing = Math.min(desiredWing, visibleHalfW * 0.64);
      const wingOffset = Math.max(3.35, Math.min(10.5, safeWing));
      leftSlotGroupRef.current.position.set(-wingOffset, 0, -0.05);
      rightSlotGroupRef.current.position.set(wingOffset, 0, -0.05);
    }

    // 6. Progressive comedic camera shake (zero at calm/taunt/Lv.1 -> mild Lv.2 -> strong Lv.3 -> max Lv.4)
    const isSneezeBlast =
      leadEgg.activeEgg === 'sneeze-blast' && leadEgg.eggPhase === 'active';
    const targetShake =
      anyBursting || maxLevel === 4 || isSneezeBlast
        ? 0.24 + jitter * 0.08
        : maxLevel === 3
          ? 0.095 + jitter * 0.06
          : maxLevel === 2
            ? 0.03 + jitter * 0.025
            : 0;
    state.shakePower += (targetShake - state.shakePower) * Math.min(1, dt * 14);

    const shakeX =
      Math.sin(state.time * 43) * state.shakePower +
      Math.cos(state.time * 67) * state.shakePower * 0.45;
    const shakeY =
      Math.cos(state.time * 51) * state.shakePower * 0.8 +
      Math.sin(state.time * 73) * state.shakePower * 0.35;
    const shakeRoll = Math.sin(state.time * 39) * state.shakePower * 0.04;

    camera.position.set(shakeX, state.camY + shakeY, state.camZ);
    camera.rotation.set(0, 0, shakeRoll);
  });

  return (
    <group>
      {/* Center Lead Animal */}
      <group position={[0, 0, 0]}>
        {renderAnimalById(leadAnimalId, slotFrames[1])}
      </group>

      {/* Panoramic 3-Animal Chorus Wing Companions */}
      {isTrio ? (
        <>
          <group ref={leftSlotGroupRef} position={[-3.85, 0, -0.05]}>
            {renderAnimalById(leftAnimalId, slotFrames[0])}
          </group>
          <group ref={rightSlotGroupRef} position={[3.85, 0, -0.05]}>
            {renderAnimalById(rightAnimalId, slotFrames[2])}
          </group>
        </>
      ) : null}
    </group>
  );
}

interface ActivePointerRecord {
  slotIndex: 0 | 1 | 2;
  startY: number;
}

export function ZooCanvasStage({
  animalId,
  frameRef,
  chorusMode = 'auto',
  onTouchBoostChange,
  onEasterEggDiscover,
  onComicBubbleChange,
}: ZooCanvasStageProps): JSX.Element {
  const effectiveQuality = useCockpitStore((state) => state.effectiveQuality);
  const dpr = QUALITY_DPR_MAP[effectiveQuality];

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerAspect, setContainerAspect] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.innerHeight > 0) {
      return window.innerWidth / window.innerHeight;
    }
    return 16 / 9;
  });

  // Track container size cleanly for responsive auto-trio panoramic detection
  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const updateAspect = () => {
      const w = el.clientWidth;
      const h = Math.max(1, el.clientHeight);
      if (w > 0) {
        setContainerAspect(w / h);
      }
    };
    updateAspect();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateAspect);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateAspect);
    return () => window.removeEventListener('resize', updateAspect);
  }, []);

  const isTrio =
    chorusMode === 'trio' ||
    (chorusMode !== 'solo' && containerAspect >= TRIO_ASPECT_THRESHOLD);

  const [leftAnimalId, leadAnimalId, rightAnimalId] = useMemo(
    () => getTrioAnimals(animalId),
    [animalId],
  );

  // Latest callback refs so controller instances remain stable without recreating
  const onDiscoverRef = useRef(onEasterEggDiscover);
  onDiscoverRef.current = onEasterEggDiscover;
  const onComicBubbleRef = useRef(onComicBubbleChange);
  onComicBubbleRef.current = onComicBubbleChange;

  const slotControllers = useMemo<
    readonly [EasterEggController, EasterEggController, EasterEggController]
  >(() => {
    const handleDiscover = (eggId: EasterEggId) => {
      onDiscoverRef.current?.(eggId);
    };
    return [
      new EasterEggController({ onDiscover: handleDiscover }),
      new EasterEggController({ onDiscover: handleDiscover }),
      new EasterEggController({ onDiscover: handleDiscover }),
    ];
  }, []);

  const slotFrames = useMemo<
    readonly [
      { current: ZooStageFrameSnapshot },
      { current: ZooStageFrameSnapshot },
      { current: ZooStageFrameSnapshot },
    ]
  >(
    () => [
      { current: createInitialSlotSnapshot() },
      { current: createInitialSlotSnapshot() },
      { current: createInitialSlotSnapshot() },
    ],
    [],
  );

  const slotTouchBoostsRef = useRef<[number, number, number]>([0, 0, 0]);

  // Reset slot easter egg gestures cleanly when switching lead animal
  useEffect(() => {
    slotControllers[0].reset();
    slotControllers[1].reset();
    slotControllers[2].reset();
    slotTouchBoostsRef.current[0] = 0;
    slotTouchBoostsRef.current[1] = 0;
    slotTouchBoostsRef.current[2] = 0;
    onComicBubbleRef.current?.(null);
  }, [animalId, slotControllers]);

  // Multi-touch pointer routing state
  const pointersMapRef = useRef<Map<number, ActivePointerRecord>>(new Map());
  const lastBoostRef = useRef(0);

  const emitTouchBoost = useCallback(
    (slotIndex: 0 | 1 | 2, nextBoost: number) => {
      const clamped = Math.max(0, Math.min(1, nextBoost));
      slotTouchBoostsRef.current[slotIndex] = clamped;
      // Lead center slot (or solo mode) reports to parent touchBoost callback
      if (slotIndex === 1) {
        if (Math.abs(clamped - lastBoostRef.current) > 0.004 || clamped === 0) {
          lastBoostRef.current = clamped;
          onTouchBoostChange?.(clamped);
        }
      }
    },
    [onTouchBoostChange],
  );

  const clearAllTouchBoosts = useCallback(() => {
    slotTouchBoostsRef.current[0] = 0;
    slotTouchBoostsRef.current[1] = 0;
    slotTouchBoostsRef.current[2] = 0;
    if (lastBoostRef.current !== 0) {
      lastBoostRef.current = 0;
      onTouchBoostChange?.(0);
    }
  }, [onTouchBoostChange]);

  useEffect(() => {
    return () => {
      clearAllTouchBoosts();
    };
  }, [clearAllTouchBoosts]);

  const computeSlotCoords = useCallback(
    (
      clientX: number,
      clientY: number,
      explicitSlot?: 0 | 1 | 2,
    ): { slotIndex: 0 | 1 | 2; localX: number; localY: number; rectHeight: number } => {
      const el = containerRef.current;
      const rect = el?.getBoundingClientRect();
      const width = Math.max(1, rect?.width ?? 1280);
      const height = Math.max(1, rect?.height ?? 720);
      const nx = Math.max(0, Math.min(1, (clientX - (rect?.left ?? 0)) / width));
      const ny = Math.max(0, Math.min(1, (clientY - (rect?.top ?? 0)) / height));
      const localY = 1 - ny * 2;

      if (!isTrio) {
        return {
          slotIndex: 1,
          localX: nx * 2 - 1,
          localY,
          rectHeight: height,
        };
      }

      const slotIndex: 0 | 1 | 2 =
        explicitSlot !== undefined
          ? explicitSlot
          : nx < 1 / 3
            ? 0
            : nx > 2 / 3
              ? 2
              : 1;
      const slotStart = slotIndex / 3;
      const slotNormX = (nx - slotStart) * 3;
      return {
        slotIndex,
        localX: Math.max(-1, Math.min(1, slotNormX * 2 - 1)),
        localY,
        rectHeight: height,
      };
    },
    [isTrio],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const { slotIndex, localX, localY } = computeSlotCoords(
        event.clientX,
        event.clientY,
      );
      pointersMapRef.current.set(event.pointerId, {
        slotIndex,
        startY: event.clientY,
      });

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or detached pointer events may not support capture
      }

      const totalStagePointers = pointersMapRef.current.size;
      const nowMs = Date.now();
      slotControllers[slotIndex].onPointerDown({
        pointerId: event.pointerId,
        localX,
        localY,
        totalStagePointers,
        nowMs,
      });

      if (totalStagePointers >= 3) {
        clearAllTouchBoosts();
        if (isTrio) {
          slotControllers[0].triggerEgg('three-finger-disco');
          slotControllers[1].triggerEgg('three-finger-disco');
          slotControllers[2].triggerEgg('three-finger-disco');
        }
      } else if (totalStagePointers >= 2) {
        clearAllTouchBoosts();
      }
    },
    [clearAllTouchBoosts, computeSlotCoords, isTrio, slotControllers],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const rec = pointersMapRef.current.get(event.pointerId);
      if (!rec) {
        return;
      }
      const { localX, localY, rectHeight } = computeSlotCoords(
        event.clientX,
        event.clientY,
        rec.slotIndex,
      );
      const totalStagePointers = pointersMapRef.current.size;
      const controller = slotControllers[rec.slotIndex];
      controller.onPointerMove({
        pointerId: event.pointerId,
        localX,
        localY,
        totalStagePointers,
        nowMs: Date.now(),
      });

      if (totalStagePointers === 1 && !controller.isGestureSuppressingTouchBoost()) {
        const upwardDelta = rec.startY - event.clientY;
        if (upwardDelta > 28) {
          const dragSpan = Math.max(120, rectHeight * 0.36);
          const normalized = (upwardDelta - 28) / dragSpan;
          emitTouchBoost(rec.slotIndex, normalized);
        } else {
          emitTouchBoost(rec.slotIndex, 0);
        }
      } else {
        emitTouchBoost(rec.slotIndex, 0);
      }
    },
    [computeSlotCoords, emitTouchBoost, slotControllers],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const rec = pointersMapRef.current.get(event.pointerId);
      if (!rec) {
        return;
      }
      pointersMapRef.current.delete(event.pointerId);
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore if capture already released
      }

      slotControllers[rec.slotIndex].onPointerUp(event.pointerId, Date.now());
      emitTouchBoost(rec.slotIndex, 0);
      if (pointersMapRef.current.size === 0) {
        clearAllTouchBoosts();
      }
    },
    [clearAllTouchBoosts, emitTouchBoost, slotControllers],
  );

  const handlePointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const rec = pointersMapRef.current.get(event.pointerId);
      if (!rec) {
        return;
      }
      pointersMapRef.current.delete(event.pointerId);
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore if capture already released
      }

      slotControllers[rec.slotIndex].onPointerCancel(event.pointerId, Date.now());
      emitTouchBoost(rec.slotIndex, 0);
      if (pointersMapRef.current.size === 0) {
        clearAllTouchBoosts();
      }
    },
    [clearAllTouchBoosts, emitTouchBoost, slotControllers],
  );

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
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
        camera={{ position: [0, CLOSEUP_CAM_Y, CLOSEUP_CAM_Z], fov: 45, near: 0.1, far: 140 }}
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

        <FlatWorldBackdrop frameRef={frameRef} />

        <StageDirector
          leadAnimalId={leadAnimalId}
          leftAnimalId={leftAnimalId}
          rightAnimalId={rightAnimalId}
          isTrio={isTrio}
          frameRef={frameRef}
          slotControllers={slotControllers}
          slotFrames={slotFrames}
          slotTouchBoostsRef={slotTouchBoostsRef}
          onComicBubbleChangeRef={onComicBubbleRef}
        />
      </Canvas>
    </div>
  );
}
