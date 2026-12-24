import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  clampFrameDelta,
  computeAdaptiveCameraFov,
} from '../systems/viewport/cameraMath';
import {
  transientAudio,
  transientTouches,
  useCockpitStore,
} from '../store/useCockpitStore';

const MAX_TOUCH_RINGS = 10;
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03);
const COLOR_DRIVER = new THREE.Color('#38f2c2');
const COLOR_PASSENGER = new THREE.Color('#ff9d3b');
const COLOR_CENTER = new THREE.Color('#4db8ff');

/**
 * Hardware readiness 3D sandbox stage:
 * - Audio-reactive energy core (verifies real mic & mock mic telemetry at 60Hz/90Hz)
 * - 16:9 safe-zone vs panoramic wing floor guides (verifies Hor+ / Vert+ FOV adaptation)
 * - Multi-touch 3D raycast rings (verifies up to 10 concurrent touches & driver/passenger zoning)
 *
 * Replace this component with actual gameplay scenes once game design requirements are specified.
 */
export function ReadyStageScene() {
  const effectiveQuality = useCockpitStore((s) => s.effectiveQuality);
  const { size, camera } = useThree();

  const coreGroupRef = useRef<THREE.Group>(null);
  const coreMeshRef = useRef<THREE.Mesh>(null);
  const coreMaterialRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const wingLeftBeaconRef = useRef<THREE.Mesh>(null);
  const wingRightBeaconRef = useRef<THREE.Mesh>(null);
  const touchRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const touchMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);

  // Reusable zero-GC scratch objects for useFrame
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pointerNdc = useMemo(() => new THREE.Vector2(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const coreColor = useMemo(() => new THREE.Color('#40c4ff'), []);

  const aspect = size.width / Math.max(1, size.height);
  const cameraMetrics = useMemo(
    () => computeAdaptiveCameraFov(aspect, 45, 8.8),
    [aspect],
  );

  // Horizontal bounds at z = 0 matching the 16:9 center safe area
  const safeHalfWidth = cameraMetrics.safeCenterWidth / 2;
  const wingBeaconX = Math.max(safeHalfWidth + 1.4, cameraMetrics.visibleWidth * 0.38);

  useFrame((state, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const t = state.clock.elapsedTime;
    const vol = transientAudio.normalizedVolume;
    const pitchHz = transientAudio.pitchHz;

    // 1. Audio-reactive central core
    if (coreGroupRef.current) {
      coreGroupRef.current.position.y = 1.45 + Math.sin(t * 1.8) * 0.12 + vol * 0.45;
      coreGroupRef.current.rotation.y += dt * (0.55 + vol * 2.4);
    }

    if (coreMeshRef.current) {
      const targetScale = 1 + vol * 0.65;
      coreMeshRef.current.scale.lerp(
        hitPoint.set(targetScale, targetScale, targetScale),
        Math.min(1, dt * 14),
      );
      coreMeshRef.current.rotation.x += dt * (0.35 + vol * 1.6);
    }

    if (coreMaterialRef.current) {
      if (pitchHz !== null) {
        const pitchRatio = Math.max(0, Math.min(1, (pitchHz - 100) / 700));
        coreColor.setHSL(0.54 - pitchRatio * 0.44, 0.88, 0.56);
      } else {
        coreColor.setHSL(0.55 + vol * 0.08, 0.82, 0.54);
      }
      coreMaterialRef.current.color.lerp(coreColor, Math.min(1, dt * 10));
      coreMaterialRef.current.emissive.copy(coreMaterialRef.current.color);
      coreMaterialRef.current.emissiveIntensity =
        0.35 + vol * 1.55 + (transientAudio.isTriggering ? 0.5 : 0);
    }

    if (haloRef.current) {
      haloRef.current.rotation.z -= dt * (0.4 + vol * 1.8);
      const haloScale = 1 + transientAudio.peak * 0.4;
      haloRef.current.scale.set(haloScale, haloScale, 1);
    }

    // 2. Subtle panoramic wing beacons (only visible on wide / panoramic screens)
    const beaconPulse = 0.9 + Math.sin(t * 2.2) * 0.12 + vol * 0.35;
    if (wingLeftBeaconRef.current) {
      wingLeftBeaconRef.current.rotation.y += dt * 0.65;
      wingLeftBeaconRef.current.scale.setScalar(beaconPulse);
    }
    if (wingRightBeaconRef.current) {
      wingRightBeaconRef.current.rotation.y -= dt * 0.65;
      wingRightBeaconRef.current.scale.setScalar(beaconPulse);
    }

    // 3. Multi-touch 3D ground raycast rings (up to 10 concurrent pointers)
    const activeTouches = transientTouches.current;
    for (let i = 0; i < MAX_TOUCH_RINGS; i += 1) {
      const ring = touchRingRefs.current[i];
      const mat = touchMatRefs.current[i];
      if (!ring || !mat) continue;

      const touch = activeTouches[i];
      if (!touch) {
        ring.visible = false;
        continue;
      }

      pointerNdc.set(touch.ndcX, touch.ndcY);
      raycaster.setFromCamera(pointerNdc, camera);
      const intersected = raycaster.ray.intersectPlane(GROUND_PLANE, hitPoint);
      if (intersected) {
        ring.visible = true;
        ring.position.set(hitPoint.x, 0.04, hitPoint.z);
        const speedBoost = Math.min(0.6, Math.hypot(touch.vx, touch.vy) * 0.15);
        const ringScale = 1 + Math.sin(t * 9 + i) * 0.1 + speedBoost;
        ring.scale.set(ringScale, ringScale, 1);

        if (touch.zone === 'driver-left') {
          mat.color.copy(COLOR_DRIVER);
        } else if (touch.zone === 'passenger-right') {
          mat.color.copy(COLOR_PASSENGER);
        } else {
          mat.color.copy(COLOR_CENTER);
        }
      } else {
        ring.visible = false;
      }
    }
  });

  const gridDivisions = effectiveQuality === 'low' ? 24 : 44;

  return (
    <>
      <color attach="background" args={['#070b12']} />
      <fog attach="fog" args={['#070b12', 14, 42]} />

      {/* Ground stage plane & panoramic horizon grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={effectiveQuality !== 'low'}>
        <planeGeometry args={[64, 32]} />
        <meshStandardMaterial color="#0b1220" roughness={0.86} metalness={0.18} />
      </mesh>

      <gridHelper args={[44, gridDivisions, '#22476b', '#122238']} position={[0, 0.01, 0]} />

      {/* 16:9 Center Safe-Zone vertical guide pillars (stay framed on every Li Auto screen) */}
      <group position={[0, 0.02, 0]}>
        <mesh position={[-safeHalfWidth, 0.02, 0]}>
          <boxGeometry args={[0.05, 0.04, 10]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.45} />
        </mesh>
        <mesh position={[safeHalfWidth, 0.02, 0]}>
          <boxGeometry args={[0.05, 0.04, 10]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.45} />
        </mesh>
      </group>

      {/* Panoramic Wing Beacons (naturally revealed on 29" 6K 32:9 & Li ONE 16.2" 3.62:1) */}
      <mesh ref={wingLeftBeaconRef} position={[-wingBeaconX, 1.15, -0.8]}>
        <octahedronGeometry args={[0.48, 0]} />
        <meshStandardMaterial
          color="#38f2c2"
          emissive="#10b981"
          emissiveIntensity={0.65}
          wireframe
        />
      </mesh>
      <mesh ref={wingRightBeaconRef} position={[wingBeaconX, 1.15, -0.8]}>
        <octahedronGeometry args={[0.48, 0]} />
        <meshStandardMaterial
          color="#ff9d3b"
          emissive="#f97316"
          emissiveIntensity={0.65}
          wireframe
        />
      </mesh>

      {/* Central Audio-Reactive Energy Core */}
      <group ref={coreGroupRef} position={[0, 1.45, 0]}>
        <mesh ref={coreMeshRef} castShadow={effectiveQuality !== 'low'}>
          <icosahedronGeometry args={[0.92, effectiveQuality === 'low' ? 0 : 1]} />
          <meshStandardMaterial
            ref={coreMaterialRef}
            color="#40c4ff"
            emissive="#0ea5e9"
            emissiveIntensity={0.45}
            roughness={0.25}
            metalness={0.6}
          />
        </mesh>

        <mesh ref={haloRef} rotation={[Math.PI / 2.4, 0, 0]}>
          <torusGeometry args={[1.55, 0.035, 12, effectiveQuality === 'low' ? 32 : 64]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.7} />
        </mesh>
      </group>

      {/* Pool of 10 Multi-Touch 3D Ground Rings */}
      {Array.from({ length: MAX_TOUCH_RINGS }, (_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            touchRingRefs.current[idx] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[0.32, 0.48, 28]} />
          <meshBasicMaterial
            ref={(el) => {
              touchMatRefs.current[idx] = el;
            }}
            color="#4db8ff"
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}
