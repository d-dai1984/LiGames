import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import { CartoonFaceRig, type FaceRigFrameSnapshot } from '../scene/CartoonFaceRig';

export interface MarmotActorProps {
  frameRef: { current: FaceRigFrameSnapshot };
  position?: [number, number, number];
  scale?: number;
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
  return new THREE.ShapeGeometry(shape, 16);
}

function createChubbyPearBodyGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.18);
  shape.bezierCurveTo(1.55, -1.18, 1.65, -0.05, 1.18, 0.92);
  shape.bezierCurveTo(0.82, 1.48, -0.82, 1.48, -1.18, 0.92);
  shape.bezierCurveTo(-1.65, -0.05, -1.55, -1.18, 0, -1.18);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 20);
}

function createComicShockwaveGeometry(
  outerR: number,
  innerR: number,
  spikes = 14,
): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const total = spikes * 2;
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / total) * Math.PI * 2;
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

function createNoseButtonGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, 0.06);
  shape.quadraticCurveTo(0, 0.11, 0.14, 0.06);
  shape.quadraticCurveTo(0.17, -0.03, 0, -0.1);
  shape.quadraticCurveTo(-0.17, -0.03, -0.14, 0.06);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 12);
}

export function MarmotActor({
  frameRef,
  position = [0, 0, 0],
  scale = 1,
}: MarmotActorProps): JSX.Element {
  const actorRootRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const bodyPivotRef = useRef<THREE.Group>(null);
  const bellyRef = useRef<THREE.Mesh>(null);
  const headPivotRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const noseRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftFootRef = useRef<THREE.Group>(null);
  const rightFootRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const shockwaveOuterRef = useRef<THREE.Mesh>(null);
  const shockwaveInnerRef = useRef<THREE.Mesh>(null);
  const roarMouthOverlayRef = useRef<THREE.Group>(null);
  const roarTongueRef = useRef<THREE.Mesh>(null);

  const animRef = useRef({
    time: 0,
    roarBlend: 0,
    reclineAngle: 0,
    boopY: 0,
    boopVel: 0,
    prevEgg: null as string | null,
    prevEggPhase: 'idle' as string,
    tickleBlend: 0,
  });

  const geometries = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 28);
    const body = createChubbyPearBodyGeometry();
    const head = createRoundedRectGeometry(2.12, 1.9, 0.9);
    const muzzle = createRoundedRectGeometry(1.18, 0.72, 0.34);
    const arm = createRoundedRectGeometry(0.42, 0.95, 0.2);
    const foot = createRoundedRectGeometry(0.76, 0.42, 0.19);
    const tail = createRoundedRectGeometry(0.46, 0.88, 0.22);
    const nose = createNoseButtonGeometry();
    const shockOuter = createComicShockwaveGeometry(2.55, 1.52, 14);
    const shockInner = createComicShockwaveGeometry(1.95, 1.2, 12);
    const buckToothLarge = createRoundedRectGeometry(0.24, 0.34, 0.08);

    return {
      circle,
      body,
      head,
      muzzle,
      arm,
      foot,
      tail,
      nose,
      shockOuter,
      shockInner,
      buckToothLarge,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometries.circle.dispose();
      geometries.body.dispose();
      geometries.head.dispose();
      geometries.muzzle.dispose();
      geometries.arm.dispose();
      geometries.foot.dispose();
      geometries.tail.dispose();
      geometries.nose.dispose();
      geometries.shockOuter.dispose();
      geometries.shockInner.dispose();
      geometries.buckToothLarge.dispose();
    };
  }, [geometries]);

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    const snap = frameRef.current;
    const state = animRef.current;
    state.time += dt;

    const egg = snap.egg;
    const activeEgg = egg?.activeEgg ?? null;
    const eggPhase = egg?.eggPhase ?? 'idle';

    const stretch = Math.max(0, Math.min(1.5, snap.stretch));
    const jitter = Math.max(0, Math.min(2, snap.jitter));
    const isBursting = snap.isBursting;
    const isScreaming = (snap.tier === 'shout' || snap.tier === 'burst' || isBursting) && !activeEgg;

    // Smooth legendary screaming marmot roar intensity (0 calm -> 1 full skyward scream!)
    const targetRoar = isBursting ? 1.0 : snap.tier === 'shout' ? 0.55 + stretch * 0.42 : 0;
    state.roarBlend += (targetRoar - state.roarBlend) * Math.min(1, dt * 11);

    // Tickle-laugh sideways floor roll blend
    const isTickle = activeEgg === 'tickle-laugh';
    state.tickleBlend += ((isTickle ? 1 : 0) - state.tickleBlend) * Math.min(1, dt * 12);

    // Boop-boing rocket launch physics!
    const isBoopWindup = activeEgg === 'boop-boing' && eggPhase === 'windup';
    const isBoopActive = activeEgg === 'boop-boing' && eggPhase === 'active';
    if (isBoopActive && state.prevEggPhase !== 'active') {
      state.boopVel = 11.8;
    }
    if (state.boopY > 0 || state.boopVel > 0) {
      state.boopVel -= 26 * dt;
      state.boopY += state.boopVel * dt;
      if (state.boopY < 0) {
        state.boopY = 0;
        state.boopVel = Math.abs(state.boopVel) > 2.2 ? -state.boopVel * 0.35 : 0;
      }
    }
    state.prevEgg = activeEgg;
    state.prevEggPhase = eggPhase;

    // Easter egg transforms
    const isDodge = activeEgg === 'dodge-poke';
    const isPinch = activeEgg === 'pinch-squash';
    const isDizzy = activeEgg === 'dizzy-spin';
    const isSneezeWindup = activeEgg === 'sneeze-blast' && eggPhase === 'windup';
    const isSneezeActive = activeEgg === 'sneeze-blast' && eggPhase === 'active';
    const isDisco = activeEgg === 'three-finger-disco';
    const isSleep = activeEgg === 'pat-sleep-bubble';

    // Body pivot positioning & comedy posture
    if (bodyPivotRef.current) {
      let bodyX = 0;
      let bodyY = state.boopY;
      let bodyRotZ = 0;
      let bodyScaleX = 1;
      let bodyScaleY = 1;

      // Gentle breathing bob in calm
      const breatheSpeed = isSleep ? 1.4 : 2.6;
      const breathe = Math.sin(state.time * breatheSpeed) * (isSleep ? 0.045 : 0.028);
      bodyScaleX -= breathe * 0.6;
      bodyScaleY += breathe;

      // Legendary Screaming Marmot: thrusts chubby belly forward & throws torso back 35°-42°!
      if (state.roarBlend > 0.02) {
        bodyRotZ += state.roarBlend * 0.42; // Dramatic lean back!
        bodyX -= state.roarBlend * 0.25;
        bodyY += isBursting ? Math.abs(Math.sin(state.time * 16)) * 0.26 : state.roarBlend * 0.1;
        bodyScaleX += state.roarBlend * 0.1;
        bodyScaleY += state.roarBlend * 0.06;
      }

      // Tickle-laugh: roll ~82° sideways onto grass convulsing violently!
      if (state.tickleBlend > 0.01) {
        const convulse = Math.sin(state.time * 30) * 0.16 * state.tickleBlend;
        bodyRotZ = bodyRotZ * (1 - state.tickleBlend) + (Math.PI * 0.45 + convulse) * state.tickleBlend;
        bodyY += -0.35 * state.tickleBlend + Math.abs(Math.sin(state.time * 24)) * 0.18 * state.tickleBlend;
        bodyX += Math.sin(state.time * 18) * 0.24 * state.tickleBlend;
      }

      // Boop-boing pancake squish -> rocket stretch
      if (isBoopWindup) {
        bodyScaleX = 1.45;
        bodyScaleY = 0.48;
      } else if (state.boopY > 0.15) {
        bodyScaleX = 0.86;
        bodyScaleY = 1.18;
      }

      // Dizzy drunken figure-8 body sway
      if (isDizzy) {
        bodyX += Math.sin(state.time * 4.2) * 0.35;
        bodyRotZ += Math.sin(state.time * 4.2) * 0.22;
      }

      // Three-finger disco groove bounce
      if (isDisco) {
        bodyY += Math.abs(Math.sin(state.time * 11)) * 0.32;
        bodyRotZ += Math.sin(state.time * 5.5) * 0.16;
        bodyX += Math.sin(state.time * 5.5) * 0.22;
      }

      // Sneeze recoil hop backward
      if (isSneezeWindup) {
        bodyRotZ += 0.24;
        bodyX += Math.sin(state.time * 55) * 0.04;
      } else if (isSneezeActive) {
        bodyRotZ -= 0.28;
        bodyX -= 0.42;
        bodyY += 0.25;
      }

      // Dodge-poke agile upper-body matrix lean
      if (isDodge && egg) {
        bodyX += egg.dodgeX * 0.42;
        bodyRotZ += egg.dodgeTilt * 0.55;
      }

      bodyPivotRef.current.position.set(bodyX, -1.2 + bodyY, 0);
      bodyPivotRef.current.rotation.z = bodyRotZ;
      bodyPivotRef.current.scale.set(bodyScaleX, bodyScaleY, 1);
    }

    // Ground shadow tracks lift & roll
    if (shadowRef.current) {
      const liftShrink = Math.max(0.45, 1 - state.boopY * 0.22);
      shadowRef.current.scale.set(
        (1.65 + state.tickleBlend * 0.55) * liftShrink,
        0.24 * liftShrink,
        1,
      );
    }

    // Chubby cream belly thrusts forward during shout/burst!
    if (bellyRef.current) {
      const bellyThrust = 1 + state.roarBlend * 0.2;
      bellyRef.current.position.set(state.roarBlend * 0.22, 1.05, 0.04);
      bellyRef.current.scale.set(0.92 * bellyThrust, 0.95 * (1 + state.roarBlend * 0.08), 1);
    }

    // Head pivot: anchored so calm head center is strictly at y = 2.0 (local y = 3.2 above foot base -1.2)!
    if (headPivotRef.current) {
      let hx = 0;
      let hy = 3.2; // -1.2 + 3.2 = +2.0 calm head center!
      let hRotZ = Math.sin(state.time * 1.45) * 0.045; // Curious gentle head tilt in calm
      let hsx = 1;
      let hsy = 1;

      // Legendary screaming marmot head thrown back 35°-42° screaming at the sky!
      if (state.roarBlend > 0.02) {
        const screamShake = Math.sin(state.time * 58) * (0.04 + jitter * 0.04) * state.roarBlend;
        hRotZ = state.roarBlend * 0.34 + screamShake; // Combines with torso 0.42 -> ~43° total skyward throw-back!
        hx += screamShake * 1.1;
        hy += state.roarBlend * 0.12 + Math.cos(state.time * 52) * 0.03 * state.roarBlend;
      }

      if (isDodge && egg) {
        hx += egg.dodgeX * 0.72;
        hy += egg.dodgeY * 0.55;
        hRotZ += egg.dodgeTilt * 0.65;
      }

      if (isPinch && egg) {
        hsx = egg.squashX;
        hsy = egg.squashY;
      }

      if (isDizzy) {
        hx += Math.sin(state.time * 6) * 0.2;
        hy += Math.sin(state.time * 12) * 0.08;
        hRotZ = Math.sin(state.time * 6) * 0.24;
      }

      if (isSneezeWindup) {
        hRotZ = 0.38 + Math.sin(state.time * 60) * 0.06;
        hy += 0.1;
      } else if (isSneezeActive) {
        hRotZ = -0.34;
        hx += 0.22;
      }

      if (isDisco) {
        hRotZ = Math.sin(state.time * 11) * 0.2;
        hy += Math.abs(Math.cos(state.time * 11)) * 0.14;
      }

      if (isSleep) {
        hRotZ = -0.14 + Math.sin(state.time * 1.4) * 0.04;
        hy -= 0.06;
      }

      headPivotRef.current.position.set(hx, hy, 0.18);
      headPivotRef.current.rotation.z = hRotZ;
      headPivotRef.current.scale.set(hsx, hsy, 1);
    }

    // Little round ears twitch in calm, droop in sleep, vibrate on roar
    const earTwitch = isSleep
      ? -0.25
      : state.roarBlend > 0.1
        ? Math.sin(state.time * 48) * 0.18 * state.roarBlend
        : Math.pow(Math.max(0, Math.sin(state.time * 2.2)), 14) * 0.22;
    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = 0.25 + earTwitch;
    }
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = -0.25 - earTwitch;
    }

    // Twitching cute marmot button nose
    if (noseRef.current) {
      const noseWiggle = isSleep
        ? 0
        : Math.sin(state.time * (isSneezeWindup ? 48 : 8.5)) * (isSneezeWindup ? 0.045 : 0.015);
      noseRef.current.position.set(noseWiggle, -0.04, 0.14);
    }

    // Stubby paws: politely tucked on chest (揣手手) in calm -> fly wide open / shake wildly on roar!
    if (leftArmRef.current && rightArmRef.current) {
      if (isTickle) {
        // Clutches belly laughing!
        leftArmRef.current.position.set(-0.56, 1.45, 0.16);
        rightArmRef.current.position.set(0.56, 1.45, 0.16);
        leftArmRef.current.rotation.z = -0.75 + Math.sin(state.time * 28) * 0.22;
        rightArmRef.current.rotation.z = 0.75 - Math.sin(state.time * 28) * 0.22;
      } else if (state.roarBlend > 0.15) {
        // Arms fly wide open / clutch cheeks shaking violently!
        const armShake = Math.sin(state.time * 44) * 0.32 * state.roarBlend;
        leftArmRef.current.position.set(-0.98 - state.roarBlend * 0.25, 1.72 + state.roarBlend * 0.42, 0.16);
        rightArmRef.current.position.set(0.98 + state.roarBlend * 0.25, 1.72 + state.roarBlend * 0.42, 0.16);
        leftArmRef.current.rotation.z = -2.05 * state.roarBlend + armShake;
        rightArmRef.current.rotation.z = 2.05 * state.roarBlend - armShake;
      } else if (isDisco) {
        leftArmRef.current.position.set(-0.95, 1.78, 0.14);
        rightArmRef.current.position.set(0.95, 1.78, 0.14);
        leftArmRef.current.rotation.z = -1.9 + Math.sin(state.time * 11) * 0.55;
        rightArmRef.current.rotation.z = 1.9 + Math.sin(state.time * 11) * 0.55;
      } else {
        // Adorable tucked paws on cream belly (揣手手)!
        const tuckBob = Math.sin(state.time * 2.6) * 0.04;
        leftArmRef.current.position.set(-0.52, 1.54 + tuckBob, 0.15);
        rightArmRef.current.position.set(0.52, 1.54 + tuckBob, 0.15);
        leftArmRef.current.rotation.z = -0.68;
        rightArmRef.current.rotation.z = 0.68;
      }
    }

    // Feet kick wildly during tickle-laugh & boop jump!
    if (leftFootRef.current && rightFootRef.current) {
      const kickAmp = isTickle ? 0.58 : state.boopY > 0.2 ? 0.42 : isBursting ? 0.25 : 0;
      const kickFreq = isTickle ? 28 : 20;
      leftFootRef.current.rotation.z = 0.08 + Math.sin(state.time * kickFreq) * kickAmp;
      rightFootRef.current.rotation.z = -0.08 - Math.sin(state.time * kickFreq + Math.PI) * kickAmp;
    }

    // Stubby tail wag
    if (tailRef.current) {
      tailRef.current.rotation.z = -0.45 + Math.sin(state.time * (isBursting ? 20 : 3.6)) * 0.22;
    }

    // Giant legendary screaming marmot jaw-drop mouth overlay (wide lower jaw, keeps star eyes & 💢 100% visible!)
    if (roarMouthOverlayRef.current) {
      const showGiantRoar = isScreaming && state.roarBlend > 0.35;
      roarMouthOverlayRef.current.visible = showGiantRoar;
      if (showGiantRoar) {
        const roarScale = 0.65 + state.roarBlend * 0.46;
        const wobbleX = 1 + Math.sin(state.time * 46) * 0.06;
        const wobbleY = 1 + Math.cos(state.time * 42) * 0.06;
        roarMouthOverlayRef.current.scale.set(roarScale * wobbleX, roarScale * wobbleY, 1);
      }
    }
    if (roarTongueRef.current) {
      roarTongueRef.current.position.set(Math.sin(state.time * 38) * 0.12, -0.22, 0.03);
    }

    // Comic jagged shockwave burst behind screaming head!
    if (shockwaveOuterRef.current && shockwaveInnerRef.current) {
      const showShock = state.roarBlend > 0.28 || isSneezeActive;
      shockwaveOuterRef.current.visible = showShock;
      shockwaveInnerRef.current.visible = showShock;
      if (showShock) {
        const intensity = isSneezeActive ? 1.1 : state.roarBlend;
        const pulse = (0.85 + intensity * 0.55) * (1 + Math.sin(state.time * 32) * 0.12);
        shockwaveOuterRef.current.scale.setScalar(pulse);
        shockwaveOuterRef.current.rotation.z = state.time * 1.8;
        shockwaveInnerRef.current.scale.setScalar(pulse * 0.86);
        shockwaveInnerRef.current.rotation.z = -state.time * 2.4;
      }
    }
  });

  return (
    <group ref={actorRootRef} position={position} scale={scale}>
      {/* Ground flat shadow */}
      <mesh ref={shadowRef} geometry={geometries.circle} position={[0, -1.18, -0.55]} scale={[1.65, 0.24, 1]}>
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Main Articulated Body Pivot anchored at foot base y = -1.2 */}
      <group ref={bodyPivotRef} position={[0, -1.2, 0]}>
        {/* Fluffy Stubby Marmot Tail */}
        <group ref={tailRef} position={[1.18, 0.72, -0.28]} rotation={[0, 0, -0.45]}>
          <mesh geometry={geometries.tail}>
            <meshBasicMaterial color="#8F5930" toneMapped={false} />
          </mesh>
        </group>

        {/* Cute Stubby Feet */}
        <group ref={leftFootRef} position={[-0.62, 0.24, -0.06]}>
          <mesh geometry={geometries.foot}>
            <meshBasicMaterial color="#9A6338" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightFootRef} position={[0.62, 0.24, -0.06]}>
          <mesh geometry={geometries.foot}>
            <meshBasicMaterial color="#9A6338" toneMapped={false} />
          </mesh>
        </group>

        {/* Chubby Caramel-Brown Pear Body */}
        <mesh geometry={geometries.body} position={[0, 1.32, 0]}>
          <meshBasicMaterial color="#C68B59" toneMapped={false} />
        </mesh>

        {/* Plump Warm Cream Belly */}
        <mesh ref={bellyRef} geometry={geometries.circle} position={[0, 1.05, 0.04]} scale={[0.92, 0.95, 1]}>
          <meshBasicMaterial color="#F7E3C6" toneMapped={false} />
        </mesh>

        {/* Cute Little Paws (tucked on belly in calm -> flailing wide on roar!) */}
        <group ref={leftArmRef} position={[-0.52, 1.54, 0.15]} rotation={[0, 0, -0.68]}>
          <mesh geometry={geometries.arm} position={[0, -0.26, 0]}>
            <meshBasicMaterial color="#B57948" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.64, 0.02]} scale={[0.2, 0.18, 1]}>
            <meshBasicMaterial color="#8F5930" toneMapped={false} />
          </mesh>
        </group>
        <group ref={rightArmRef} position={[0.52, 1.54, 0.15]} rotation={[0, 0, 0.68]}>
          <mesh geometry={geometries.arm} position={[0, -0.26, 0]}>
            <meshBasicMaterial color="#B57948" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0, -0.64, 0.02]} scale={[0.2, 0.18, 1]}>
            <meshBasicMaterial color="#8F5930" toneMapped={false} />
          </mesh>
        </group>

        {/* Big Chubby Chibi Marmot Head (world center strictly y = 2.0 in calm!) */}
        <group ref={headPivotRef} position={[0, 3.2, 0.18]}>
          {/* Comic Jagged Shockwave Bursts behind screaming head! */}
          <mesh ref={shockwaveOuterRef} geometry={geometries.shockOuter} position={[0, 0.06, -0.32]} visible={false}>
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
          <mesh ref={shockwaveInnerRef} geometry={geometries.shockInner} position={[0, 0.06, -0.28]} visible={false}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>

          {/* Little Round Caramel Ears */}
          <group ref={leftEarRef} position={[-0.84, 0.68, -0.06]}>
            <mesh geometry={geometries.circle} scale={[0.31, 0.31, 1]}>
              <meshBasicMaterial color="#B57948" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[0.02, -0.02, 0.02]} scale={[0.17, 0.17, 1]}>
              <meshBasicMaterial color="#F2C6B6" toneMapped={false} />
            </mesh>
          </group>
          <group ref={rightEarRef} position={[0.84, 0.68, -0.06]}>
            <mesh geometry={geometries.circle} scale={[0.31, 0.31, 1]}>
              <meshBasicMaterial color="#B57948" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.circle} position={[-0.02, -0.02, 0.02]} scale={[0.17, 0.17, 1]}>
              <meshBasicMaterial color="#F2C6B6" toneMapped={false} />
            </mesh>
          </group>

          {/* Big Chubby Round Caramel Head */}
          <mesh geometry={geometries.head}>
            <meshBasicMaterial color="#C68B59" toneMapped={false} />
          </mesh>

          {/* Soft Forehead Lighter Crown Accent */}
          <mesh geometry={geometries.circle} position={[0, 0.48, 0.02]} scale={[0.56, 0.32, 1]}>
            <meshBasicMaterial color="#D49A68" toneMapped={false} />
          </mesh>

          {/* Puffy Cream Muzzle & Double Cheeks */}
          <mesh geometry={geometries.muzzle} position={[0, -0.26, 0.04]}>
            <meshBasicMaterial color="#F7E3C6" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[-0.36, -0.18, 0.05]} scale={[0.36, 0.3, 1]}>
            <meshBasicMaterial color="#F7E3C6" toneMapped={false} />
          </mesh>
          <mesh geometry={geometries.circle} position={[0.36, -0.18, 0.05]} scale={[0.36, 0.3, 1]}>
            <meshBasicMaterial color="#F7E3C6" toneMapped={false} />
          </mesh>

          {/* Twitching Cute Button Nose */}
          <mesh ref={noseRef} geometry={geometries.nose} position={[0, -0.04, 0.14]}>
            <meshBasicMaterial color="#5C341E" toneMapped={false} />
          </mesh>

          {/* Upgraded 4-Tier + 8-Egg Cartoon Face Rig */}
          <CartoonFaceRig
            frameRef={frameRef}
            position={[0, 0.05, 0.18]}
            scale={1.26}
            eyeSpread={0.39}
            eyeY={0.18}
            mouthY={-0.25}
            cheekSpread={0.58}
            cheekY={-0.08}
            cheekColor="#FF92A8"
            calmMouthStyle="omega"
            showBuckTeeth
            mouthScaleMultiplier={1.48}
          />

          {/* Legendary "啊————！！" Giant Jaw-Dropping Screaming Mouth Overlay (anchored on lower jaw below nose/eyes) */}
          <group ref={roarMouthOverlayRef} position={[0, -0.7, 0.24]} visible={false}>
            <mesh geometry={geometries.circle} scale={[0.94, 0.45, 1]}>
              <meshBasicMaterial color="#4A1713" toneMapped={false} />
            </mesh>
            {/* Wild Vibrating Pink Tongue */}
            <mesh
              ref={roarTongueRef}
              geometry={geometries.circle}
              position={[0, -0.22, 0.03]}
              scale={[0.56, 0.26, 1]}
            >
              <meshBasicMaterial color="#FF6892" toneMapped={false} />
            </mesh>
            {/* Giant Vibrating Buck Teeth along Upper Jaw Lip */}
            <mesh geometry={geometries.buckToothLarge} position={[-0.16, 0.32, 0.04]} scale={[1, 0.78, 1]}>
              <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
            </mesh>
            <mesh geometry={geometries.buckToothLarge} position={[0.16, 0.32, 0.04]} scale={[1, 0.78, 1]}>
              <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
