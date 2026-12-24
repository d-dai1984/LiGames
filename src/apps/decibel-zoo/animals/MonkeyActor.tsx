import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig, type FaceRigFrameSnapshot } from '../scene/CartoonFaceRig';

export interface MonkeyActorProps {
  frameRef: { current: FaceRigFrameSnapshot };
}

const STEAM_COUNT = 18;
const RADAR_RING_COUNT = 4;

interface SteamPuff {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  baseScale: number;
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

function createCurlyTailGeometry(): THREE.ShapeGeometry {
  // Playful flat S-curved cartoon monkey tail
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.75, -0.15, 0),
    new THREE.Vector3(1.38, 0.35, 0),
    new THREE.Vector3(1.56, 1.05, 0),
    new THREE.Vector3(1.22, 1.48, 0),
    new THREE.Vector3(0.92, 1.24, 0),
  ]);
  const pts = curve.getPoints(28);
  const halfThick = 0.11;
  const shape = new THREE.Shape();

  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const px = pts[i].x + nx * halfThick;
    const py = pts[i].y + ny * halfThick;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    shape.lineTo(pts[i].x - nx * halfThick, pts[i].y - ny * halfThick);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

function createSteamCloudGeometry(): THREE.ShapeGeometry {
  // Simple star-shaped polar outer envelope of 4 overlapping puffs (zero self-intersection)
  const lobes: readonly [number, number, number][] = [
    [-0.18, 0.0, 0.22],
    [0.18, 0.0, 0.22],
    [0.02, 0.14, 0.23],
    [-0.02, -0.1, 0.2],
  ];
  const samples = 48;
  const shape = new THREE.Shape();

  for (let i = 0; i < samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    let bestT = 0.16;

    for (let k = 0; k < lobes.length; k += 1) {
      const [cx, cy, r] = lobes[k];
      const proj = cx * dx + cy * dy;
      const distSq = cx * cx + cy * cy;
      const disc = proj * proj - (distSq - r * r);
      if (disc >= 0) {
        const hit = proj + Math.sqrt(disc);
        if (hit > bestT) {
          bestT = hit;
        }
      }
    }

    const px = dx * bestT;
    const py = dy * bestT;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 1);
}

export function MonkeyActor({ frameRef }: MonkeyActorProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftOuterEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightOuterEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const leftInnerEarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightInnerEarMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const radarRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const radarMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const steamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const steamMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  // Pre-allocated THREE.Color scratch objects (zero GC in useFrame)
  const colorsRef = useRef({
    cocoa: new THREE.Color('#9C6234'),
    tan: new THREE.Color('#F3C892'),
    redOuter: new THREE.Color('#FF2F38'),
    redInner: new THREE.Color('#FF8E85'),
    scratchOuter: new THREE.Color('#9C6234'),
    scratchInner: new THREE.Color('#F3C892'),
  });

  const animRef = useRef<{
    time: number;
    earInflation: number;
    earVel: number;
    steamCooldown: number;
    seed: number;
    steam: SteamPuff[];
  }>({
    time: 0,
    earInflation: 1,
    earVel: 0,
    steamCooldown: 0,
    seed: 41,
    steam: Array.from({ length: STEAM_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      baseScale: 0.7,
    })),
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 28);
    const body = createRoundedRectGeometry(1.75, 1.62, 0.82);
    const arm = createRoundedRectGeometry(0.36, 1.05, 0.17);
    const leg = createRoundedRectGeometry(0.42, 0.85, 0.2);
    const foot = createRoundedRectGeometry(0.56, 0.3, 0.14);
    const muzzle = createRoundedRectGeometry(1.42, 0.76, 0.37);
    const hairCurl = createRoundedRectGeometry(0.22, 0.44, 0.11);
    const tail = createCurlyTailGeometry();
    const radarRing = new THREE.RingGeometry(0.86, 1.0, 32);
    const steam = createSteamCloudGeometry();

    return {
      circle,
      body,
      arm,
      leg,
      foot,
      muzzle,
      hairCurl,
      tail,
      radarRing,
      steam,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.arm.dispose();
      geometries.leg.dispose();
      geometries.foot.dispose();
      geometries.muzzle.dispose();
      geometries.hairCurl.dispose();
      geometries.tail.dispose();
      geometries.radarRing.dispose();
      geometries.steam.dispose();
    };
  }, [geometries]);

  const nextRand = (): number => {
    const st = animRef.current;
    st.seed = (st.seed * 16807) % 2147483647;
    return (st.seed - 1) / 2147483646;
  };

  const spawnSteamPuff = (x: number, y: number, vx: number, vy: number, scale: number): void => {
    const list = animRef.current.steam;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.age = 0;
        p.life = 0.85 + nextRand() * 0.55;
        p.baseScale = scale;
        break;
      }
    }
  };

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
    const cols = colorsRef.current;
    state.time += dt;

    const stretch = Math.max(0, Math.min(1.4, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));
    const isBursting = snap.isBursting;

    // Oversized Round Ears inflate 2.5x - 4.0x like pressurized radar balloons!
    const targetInflation = 1.0 + stretch * 2.15 + (isBursting ? 0.8 : 0);
    const acc = (targetInflation - state.earInflation) * 96 - state.earVel * 7.4;
    state.earVel += acc * dt;
    state.earInflation = Math.max(0.92, state.earInflation + state.earVel * dt);

    const balloonPulse =
      isBursting || snap.tier === 'shout'
        ? Math.sin(state.time * 32) * (0.08 + jitter * 0.07)
        : 0;
    const earScale = state.earInflation + balloonPulse;

    // Ears slide outward along X as they balloon so they frame the head hilariously
    const earOffsetX = 0.88 + (state.earInflation - 1) * 0.34;
    if (leftEarRef.current) {
      leftEarRef.current.position.set(-earOffsetX, 0.14, -0.06);
      leftEarRef.current.scale.set(earScale, earScale * (1 - balloonPulse * 0.35), 1);
    }
    if (rightEarRef.current) {
      rightEarRef.current.position.set(earOffsetX, 0.14, -0.06);
      rightEarRef.current.scale.set(earScale, earScale * (1 - balloonPulse * 0.35), 1);
    }

    // Smoothly blush ears from cocoa/tan into glowing bright red radar balloons!
    const redness = Math.max(
      0,
      Math.min(1, (state.earInflation - 1.15) / 1.75 + (isBursting ? 0.35 : 0)),
    );
    cols.scratchOuter.copy(cols.cocoa).lerp(cols.redOuter, redness);
    cols.scratchInner.copy(cols.tan).lerp(cols.redInner, redness);

    if (leftOuterEarMatRef.current) {
      leftOuterEarMatRef.current.color.copy(cols.scratchOuter);
    }
    if (rightOuterEarMatRef.current) {
      rightOuterEarMatRef.current.color.copy(cols.scratchOuter);
    }
    if (leftInnerEarMatRef.current) {
      leftInnerEarMatRef.current.color.copy(cols.scratchInner);
    }
    if (rightInnerEarMatRef.current) {
      rightInnerEarMatRef.current.color.copy(cols.scratchInner);
    }

    // Pulsing red radar rings emanating from both giant red ears!
    const showRadar = redness > 0.38;
    for (let i = 0; i < RADAR_RING_COUNT; i += 1) {
      const ring = radarRingRefs.current[i];
      const mat = radarMatRefs.current[i];
      if (!ring || !mat) {
        continue;
      }
      if (!showRadar) {
        ring.visible = false;
        continue;
      }
      const side = i % 2 === 0 ? -1 : 1;
      const phaseOffset = i >= 2 ? 0.5 : 0;
      const cycle = (state.time * (isBursting ? 2.4 : 1.5) + phaseOffset) % 1;
      ring.visible = true;
      ring.position.set(side * earOffsetX, 0.14, -0.14);
      const rScale = 0.52 * earScale * (1 + cycle * 1.15);
      ring.scale.set(rScale, rScale, 1);
      mat.opacity = (1 - cycle) * redness * 0.65;
    }

    // Root excited jump & comical head swell
    if (rootRef.current) {
      const bounce = isBursting
        ? Math.abs(Math.sin(state.time * 16)) * 0.34
        : snap.tier === 'shout'
          ? Math.abs(Math.sin(state.time * 11)) * 0.12
          : 0;
      rootRef.current.position.set(0, -2.25 + bounce, 0);
    }

    if (bodyRef.current) {
      const breathe = Math.sin(state.time * 3) * 0.03;
      bodyRef.current.scale.set(1 - breathe, 1 + breathe, 1);
    }

    if (headRef.current) {
      const headSwell = 1 + (isBursting ? 0.12 : stretch * 0.05);
      const headShake =
        isBursting || snap.tier === 'shout'
          ? Math.sin(state.time * 56) * (0.03 + jitter * 0.025)
          : 0;
      headRef.current.position.set(headShake, 2.34, 0.16);
      headRef.current.scale.setScalar(headSwell);
    }

    // Arms wave wildly up when shouting/bursting
    const armLift = isBursting
      ? 1.55 + Math.sin(state.time * 22) * 0.32
      : stretch * 1.15 + Math.sin(state.time * 4) * 0.08;
    if (leftArmRef.current) {
      leftArmRef.current.rotation.z = -0.35 - armLift;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.z = 0.35 + armLift;
    }

    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(state.time * (isBursting ? 16 : 3.2)) * (0.14 + stretch * 0.25);
    }

    // Cartoon White Steam Puffs rising from head & ears during isBursting (and peak shout)!
    state.steamCooldown -= dt;
    if (isBursting && state.steamCooldown <= 0) {
      // Top head kettle jet + side ear steam puffs!
      spawnSteamPuff(
        (nextRand() - 0.5) * 0.45,
        3.35,
        (nextRand() - 0.5) * 1.1,
        2.6 + nextRand() * 1.4,
        0.75 + nextRand() * 0.55,
      );
      const side = nextRand() > 0.5 ? 1 : -1;
      spawnSteamPuff(
        side * (earOffsetX + 0.35),
        2.65,
        side * (1.2 + nextRand() * 1.1),
        2.1 + nextRand() * 1.0,
        0.65 + nextRand() * 0.45,
      );
      state.steamCooldown = 0.09;
    } else if (snap.tier === 'shout' && stretch > 0.65 && state.steamCooldown <= 0) {
      spawnSteamPuff(
        (nextRand() - 0.5) * 0.5,
        3.25,
        (nextRand() - 0.5) * 0.7,
        2.1 + nextRand() * 0.8,
        0.55 + nextRand() * 0.35,
      );
      state.steamCooldown = 0.22;
    }

    for (let i = 0; i < STEAM_COUNT; i += 1) {
      const p = state.steam[i];
      const mesh = steamRefs.current[i];
      const mat = steamMatRefs.current[i];
      if (!mesh || !mat) {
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
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - Math.min(0.8, dt * 1.6);
      p.vy += 0.6 * dt;

      const t = p.age / p.life;
      const grow = p.baseScale * (0.45 + t * 1.35);
      mesh.visible = true;
      mesh.position.set(p.x, p.y, 0.65 + (i % 5) * 0.02);
      mesh.scale.setScalar(grow);
      mat.opacity = t < 0.15 ? (t / 0.15) * 0.92 : (1 - t) * 0.92;
    }
  });

  return (
    <group ref={rootRef} position={[0, -2.25, 0]}>
      {/* Ground flat shadow */}
      <mesh geometry={geometries.circle} position={[0, 0.02, -0.55]} scale={[1.45, 0.22, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Playful Curly Monkey Tail */}
      <group ref={tailRef} position={[0.52, 0.85, -0.32]}>
        <mesh geometry={geometries.tail}>
          <meshBasicMaterial color="#7E4C25" toneMapped={false} />
        </mesh>
      </group>

      {/* Legs & Cute Tan Feet */}
      <group position={[-0.48, 0.5, -0.06]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#875228" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.foot} position={[-0.1, -0.34, 0.03]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>
      </group>
      <group position={[0.48, 0.5, -0.06]}>
        <mesh geometry={geometries.leg}>
          <meshBasicMaterial color="#875228" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.foot} position={[0.1, -0.34, 0.03]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>
      </group>

      {/* Warm Cocoa Body + Tan Belly + Waving Arms */}
      <group ref={bodyRef} position={[0, 1.24, 0]}>
        <group ref={leftArmRef} position={[-0.78, 0.36, -0.04]} rotation={[0, 0, -0.35]}>
          <mesh geometry={geometries.arm} position={[0, -0.38, 0]}>
            <meshBasicMaterial color="#8E582C" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.84, 0.02]} scale={[0.2, 0.2, 1]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        <group ref={rightArmRef} position={[0.78, 0.36, -0.04]} rotation={[0, 0, 0.35]}>
          <mesh geometry={geometries.arm} position={[0, -0.38, 0]}>
            <meshBasicMaterial color="#8E582C" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.84, 0.02]} scale={[0.2, 0.2, 1]}>
            <meshBasicMaterial color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        <mesh geometry={geometries.body}>
          <meshBasicMaterial color="#9C6234" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0, -0.08, 0.04]} scale={[0.56, 0.62, 1]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>
      </group>

      {/* Monkey Head + Oversized Inflating Radar-Balloon Ears + Tan Face Mask */}
      <group ref={headRef} position={[0, 2.34, 0.16]}>
        {/* Red Radar Balloon Rings */}
        {Array.from({ length: RADAR_RING_COUNT }, (_, idx) => (
          <mesh
            key={`radar-ring-${idx}`}
            ref={(el) => {
              radarRingRefs.current[idx] = el;
            }}
            geometry={geometries.radarRing}
            visible={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                radarMatRefs.current[idx] = el;
              }}
              color="#FF4747"
              transparent
              opacity={0.5}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* Left Giant Inflating Ear */}
        <group ref={leftEarRef} position={[-0.88, 0.14, -0.06]}>
          <mesh geometry={geometries.circle} scale={[0.44, 0.44, 1]}>
            <meshBasicMaterial ref={leftOuterEarMatRef} color="#9C6234" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.02, 0, 0.02]} scale={[0.29, 0.29, 1]}>
            <meshBasicMaterial ref={leftInnerEarMatRef} color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        {/* Right Giant Inflating Ear */}
        <group ref={rightEarRef} position={[0.88, 0.14, -0.06]}>
          <mesh geometry={geometries.circle} scale={[0.44, 0.44, 1]}>
            <meshBasicMaterial ref={rightOuterEarMatRef} color="#9C6234" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.02, 0, 0.02]} scale={[0.29, 0.29, 1]}>
            <meshBasicMaterial ref={rightInnerEarMatRef} color="#F3C892" toneMapped={false} />
          </mesh>
        </group>

        {/* Playful Top Hair Tufts */}
        <mesh geometry={geometries.hairCurl} position={[-0.1, 0.94, -0.02]} rotation={[0, 0, 0.25]}>
          <meshBasicMaterial color="#9C6234" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.hairCurl} position={[0.14, 0.92, -0.02]} rotation={[0, 0, -0.35]}>
          <meshBasicMaterial color="#9C6234" toneMapped={false} />
        </mesh>

        {/* Round Cocoa Head Base */}
        <mesh geometry={geometries.circle} scale={[0.96, 0.9, 1]}>
          <meshBasicMaterial color="#9C6234" toneMapped={false} />
        </mesh>

        {/* Iconic Heart/Peanut Tan Face Mask */}
        <mesh geometry={geometries.circle} position={[-0.31, 0.18, 0.04]} scale={[0.44, 0.44, 1]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.31, 0.18, 0.04]} scale={[0.44, 0.44, 1]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.muzzle} position={[0, -0.24, 0.05]}>
          <meshBasicMaterial color="#F3C892" toneMapped={false} />
        </mesh>

        {/* Cute Cocoa Nostrils */}
        <mesh geometry={geometries.circle} position={[-0.08, -0.02, 0.09]} scale={[0.04, 0.028, 1]}>
          <meshBasicMaterial color="#6D3F1C" toneMapped={false} />
        </mesh>
        <mesh geometry={geometries.circle} position={[0.08, -0.02, 0.09]} scale={[0.04, 0.028, 1]}>
          <meshBasicMaterial color="#6D3F1C" toneMapped={false} />
        </mesh>

        {/* 4-Tier Hilarious Cartoon Face with Extra-Massive Mouth */}
        <CartoonFaceRig
          frameRef={frameRef}
          position={[0, 0.02, 0.18]}
          scale={1.06}
          eyeSpread={0.33}
          eyeY={0.2}
          mouthY={-0.28}
          cheekSpread={0.54}
          cheekY={-0.1}
          cheekColor="#FF7C8B"
          mouthScaleMultiplier={1.36}
        />
      </group>

      {/* Pre-allocated Zero-GC Cartoon White Steam Puff Pool */}
      <group>
        {Array.from({ length: STEAM_COUNT }, (_, idx) => (
          <mesh
            key={`monkey-steam-${idx}`}
            ref={(el) => {
              steamRefs.current[idx] = el;
            }}
            geometry={geometries.steam}
            visible={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                steamMatRefs.current[idx] = el;
              }}
              color="#FFFFFF"
              transparent
              opacity={0.9}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
