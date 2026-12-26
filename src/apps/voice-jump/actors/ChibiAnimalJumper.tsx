import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import {
  CartoonFaceRig,
  type FaceRigFrameSnapshot,
} from '../../decibel-zoo/scene/CartoonFaceRig';
import type { ParkourRunnerState } from '../parkourEngine';
import type { JumperAnimalId } from '../types';

export interface ChibiAnimalJumperProps {
  runner: ParkourRunnerState;
  isLeader: boolean;
}

interface AnimalPalette {
  body: string;
  belly: string;
  accent: string;
  earInner: string;
  cheek: string;
  buckTeeth: boolean;
}

const ANIMAL_PALETTES: Record<JumperAnimalId, AnimalPalette> = {
  marmot: {
    body: '#C68B59',
    belly: '#F7E3C6',
    accent: '#8F5930',
    earInner: '#F2C6B6',
    cheek: '#FF92A8',
    buckTeeth: true,
  },
  rabbit: {
    body: '#FFF8F4',
    belly: '#FFE4EC',
    accent: '#F0CFD6',
    earInner: '#FF9EB5',
    cheek: '#FF8AA8',
    buckTeeth: true,
  },
  giraffe: {
    body: '#F7C331',
    belly: '#FFF3C8',
    accent: '#8C5327',
    earInner: '#FFD966',
    cheek: '#FF8DA1',
    buckTeeth: false,
  },
  elephant: {
    body: '#B2B4C2',
    belly: '#DCE0EC',
    accent: '#8C90A4',
    earInner: '#E5889E',
    cheek: '#E5889E',
    buckTeeth: false,
  },
  monkey: {
    body: '#B9642A',
    belly: '#F8D7B0',
    accent: '#7A3E16',
    earInner: '#F6C694',
    cheek: '#FF8A80',
    buckTeeth: false,
  },
};

function createRoundedShape(w: number, h: number, r: number): THREE.ShapeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + rad, -hh);
  shape.lineTo(hw - rad, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  shape.lineTo(hw, hh - rad);
  shape.quadraticCurveTo(hw, hh, hw - rad, hh);
  shape.lineTo(-hw + rad, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  shape.lineTo(-hw, -hh + rad);
  shape.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 10);
}

function createFlameShape(w: number, h: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(-w * 0.7, h * 0.25, -w * 0.35, h * 0.75);
  shape.lineTo(0, h);
  shape.lineTo(w * 0.35, h * 0.72);
  shape.quadraticCurveTo(w * 0.7, h * 0.25, 0, 0);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 8);
}

function createSpokedWheelShape(outerR: number, innerR: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const teeth = 8;
  const total = teeth * 2;
  for (let i = 0; i < total; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / total) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

const RAINBOW_COLORS = ['#FF595E', '#FF924C', '#FFCA3A', '#8AC926', '#1982C4'] as const;

function createNameplateTexture(
  label: string,
  accentColor: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Draw chunky cartoon cream pill with colored border
  const r = 30;
  const x = 6;
  const y = 8;
  const w = 308;
  const h = 58;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = '#FBF8EE';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  ctx.fillStyle = '#3A2313';
  ctx.font =
    '900 26px "PingFang SC", "Hiragino Maru Gothic ProN", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, y + h / 2 + 1, w - 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2-head-tall flat-vector chibi animal jumper with CartoonFaceRig,
 * 3-tier Combo transformations (Fire-Butt, Wind-Fire Wheels, Rainbow Rocket),
 * Fire-Butt Rescue blast, and all 6 slapstick death animations.
 */
export function ChibiAnimalJumper({
  runner,
  isLeader,
}: ChibiAnimalJumperProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const chargeRingRef = useRef<THREE.Mesh>(null);
  const chargeRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const fireButtGroupRef = useRef<THREE.Group>(null);
  const rescueBlastRef = useRef<THREE.Group>(null);
  const leftWheelRef = useRef<THREE.Mesh>(null);
  const rightWheelRef = useRef<THREE.Mesh>(null);
  const rocketPackRef = useRef<THREE.Group>(null);
  const rainbowTrailRef = useRef<THREE.Group>(null);
  const coyoteSignRef = useRef<THREE.Group>(null);
  const scratchMarksRef = useRef<THREE.Group>(null);
  const stormCloudRef = useRef<THREE.Group>(null);

  const timeRef = useRef(0);

  // Zero-GC face snapshot passed straight into CartoonFaceRig
  const faceSnapRef = useRef<FaceRigFrameSnapshot>({
    db: 30,
    stretch: 0,
    jitter: 0,
    burstCharge: 0,
    isBursting: false,
    tier: 'calm',
    egg: {
      activeEgg: null,
      eggProgress: 0,
      eggPhase: 'idle',
      dodgeX: 0,
      dodgeY: 0,
      dodgeTilt: 0,
      squashX: 1,
      squashY: 1,
      comicBubbleText: null,
    },
  });

  const geoms = useMemo(() => {
    const circle = new THREE.CircleGeometry(1, 22);
    const body = createRoundedShape(0.84, 0.78, 0.36);
    const head = createRoundedShape(0.96, 0.86, 0.4);
    const leg = createRoundedShape(0.24, 0.34, 0.11);
    const rabbitEar = createRoundedShape(0.24, 0.68, 0.12);
    const flameOuter = createFlameShape(0.46, 0.85);
    const flameInner = createFlameShape(0.26, 0.56);
    const wheel = createSpokedWheelShape(0.32, 0.2);
    const ring = new THREE.RingGeometry(0.76, 1.0, 28);
    const pack = createRoundedShape(0.42, 0.62, 0.12);
    const ribbon = new THREE.PlaneGeometry(1.5, 0.11);
    const signBoard = createRoundedShape(0.56, 0.44, 0.08);
    const scratch = new THREE.PlaneGeometry(0.06, 0.65);
    return {
      circle,
      body,
      head,
      leg,
      rabbitEar,
      flameOuter,
      flameInner,
      wheel,
      ring,
      pack,
      ribbon,
      signBoard,
      scratch,
    };
  }, []);

  useEffect(() => {
    return () => {
      geoms.circle.dispose();
      geoms.body.dispose();
      geoms.head.dispose();
      geoms.leg.dispose();
      geoms.rabbitEar.dispose();
      geoms.flameOuter.dispose();
      geoms.flameInner.dispose();
      geoms.wheel.dispose();
      geoms.ring.dispose();
      geoms.pack.dispose();
      geoms.ribbon.dispose();
      geoms.signBoard.dispose();
      geoms.scratch.dispose();
    };
  }, [geoms]);

  const palette = ANIMAL_PALETTES[runner.animal];
  const ghostOpacity = isLeader ? 1 : 0.9;

  const nameplateLabel = `P${runner.slot} ${runner.nickname} ${runner.distanceM.toFixed(1)}m`;
  const nameplateTex = useMemo(
    () => createNameplateTexture(nameplateLabel, runner.accentColor),
    [nameplateLabel, runner.accentColor],
  );

  useEffect(() => {
    return () => {
      nameplateTex?.dispose();
    };
  }, [nameplateTex]);

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    timeRef.current += dt;
    const t = timeRef.current;

    // 1. Update CartoonFaceRig zero-GC snapshot based on current parkour state
    const face = faceSnapRef.current;
    const isCharging = runner.state === 'charging';
    const isRescuing = runner.state === 'rescuing';
    const isDying = runner.state === 'dying';
    const isDead = runner.state === 'dead';
    const showSunglasses = runner.comboTier === 2 && runner.alive && !isRescuing;

    face.db = isCharging ? 60 + runner.chargeNormalized * 42 : isRescuing ? 100 : 34;
    face.stretch = isCharging ? runner.chargeNormalized * 0.95 : isRescuing ? 1.1 : 0;
    face.jitter = isCharging ? runner.chargeNormalized * 0.9 : isDying || isRescuing ? 1.2 : 0;
    face.isBursting = runner.comboTier === 3 && runner.alive;
    face.tier =
      runner.comboTier === 3 && runner.alive
        ? 'burst'
        : isRescuing || isDying || (isCharging && runner.chargeNormalized > 0.55)
          ? 'shout'
          : isCharging || runner.comboTier >= 1
            ? 'talk'
            : 'calm';

    if (face.egg) {
      face.egg.activeEgg = showSunglasses
        ? 'three-finger-disco'
        : isDying && (runner.deathReason === 'edge-scrape' || runner.deathReason === 'jelly-slip')
          ? 'dizzy-spin'
          : null;
    }

    // 2. Compute world position, squash-and-stretch, and slapstick death choreography
    const root = rootRef.current;
    const rig = bodyRigRef.current;
    if (!root || !rig) return;

    root.visible = !isDead;
    if (isDead) return;

    let posX = runner.worldX;
    let posY = runner.worldY + runner.laneOffsetY;
    let posZ = runner.laneOffsetZ;
    let scaleX = 1;
    let scaleY = 1;
    let rotZ = 0;

    if (isCharging) {
      const c = runner.chargeNormalized;
      scaleY = 1 - c * 0.44;
      scaleX = 1 + c * 0.34;
      const tremble = Math.sin(t * 48) * c * 0.04;
      posX += tremble;
    } else if (runner.state === 'jumping') {
      const fp = runner.flightProgress;
      scaleX = 0.88 + Math.abs(fp - 0.5) * 0.24;
      scaleY = 1.15 - Math.abs(fp - 0.5) * 0.22;
      // Playful front-flip during Tier 2/3 Combo jumps!
      rotZ =
        runner.comboTier >= 2
          ? -fp * Math.PI * 2
          : Math.sin(fp * Math.PI) * -0.18;
    } else if (runner.state === 'stumbling') {
      rotZ = Math.sin(t * 28) * 0.28;
    } else if (isRescuing) {
      rotZ = -0.35 + Math.sin(t * 40) * 0.08;
      scaleX = 1.15;
      scaleY = 0.88;
    } else if (isDying) {
      const p = Math.min(1, runner.stateTimerSec / Math.max(0.01, runner.stateDurationSec));
      switch (runner.deathReason) {
        case 'edge-scrape':
          // Chin slams front corner, squashes flat, claws downward
          scaleX = p < 0.25 ? 1.38 : 1.05;
          scaleY = p < 0.25 ? 0.62 : 0.95;
          posY -= Math.max(0, p - 0.22) * 5.2;
          rotZ = -0.22 - p * 0.45;
          break;
        case 'midair-coyote':
          // Freezes mid-air 0.38s staring at camera, then drops straight down like an anvil!
          if (p > 0.32) {
            const drop = (p - 0.32) / 0.68;
            posY -= drop * drop * 7.5;
            scaleX = 0.82;
            scaleY = 1.28;
          } else {
            posX += Math.sin(t * 50) * 0.04;
          }
          break;
        case 'overshoot-split':
          // Slips off far edge in a 180° split tumbling backward
          posX += p * 2.2;
          posY -= p * p * 6.2;
          rotZ = -p * Math.PI * 2.6;
          break;
        case 'overcharge-glass':
          // Catapults straight toward camera Z, splats wide on screen glass and slides down!
          if (p < 0.28) {
            const launch = p / 0.28;
            posZ += launch * 4.5;
            posY += launch * 2.1;
            scaleX = 1 + launch * 0.65;
            scaleY = 1 + launch * 0.45;
          } else {
            const slide = (p - 0.28) / 0.72;
            posZ += 4.5;
            posY += 2.1 - slide * 4.6;
            scaleX = 1.85;
            scaleY = 1.25;
          }
          break;
        case 'jelly-slip':
          // Pinwheel cartwheel soaring upward then plummeting
          posX += p * 2.8;
          posY += Math.sin(p * Math.PI) * 2.4 - p * p * 5.5;
          rotZ = -p * Math.PI * 5.5;
          break;
        case 'storm-swept':
          // Swept upward-left by grumpy thundercloud
          posX -= p * 3.8;
          posY += p * 2.8 + Math.sin(t * 24) * 0.15;
          rotZ = p * Math.PI * 3.5;
          break;
      }
    } else {
      // Gentle idle breathing bob
      const bob = Math.sin(t * 3.4 + runner.slot) * 0.03;
      scaleX = 1 - bob * 0.6;
      scaleY = 1 + bob;
    }

    root.position.set(posX, posY, posZ);
    rig.scale.set(scaleX, scaleY, 1);
    rig.rotation.z = rotZ;

    // Leg animations (180° splits during overshoot-split, kicking during jumps/deaths)
    if (leftLegRef.current && rightLegRef.current) {
      if (isDying && runner.deathReason === 'overshoot-split') {
        leftLegRef.current.rotation.z = -1.38;
        rightLegRef.current.rotation.z = 1.38;
      } else if (runner.state === 'jumping' || isDying) {
        leftLegRef.current.rotation.z = Math.sin(t * 22) * 0.55;
        rightLegRef.current.rotation.z = -Math.sin(t * 22) * 0.55;
      } else {
        leftLegRef.current.rotation.z = 0;
        rightLegRef.current.rotation.z = 0;
      }
    }

    // Concentric soundwave ring pulsing inward under feet during voice charge
    if (chargeRingRef.current && chargeRingMatRef.current) {
      chargeRingRef.current.visible = isCharging;
      if (isCharging) {
        const pulse = 1 - ((t * 2.6) % 1);
        const s = 0.45 + pulse * (0.85 + runner.chargeNormalized * 0.7);
        chargeRingRef.current.scale.set(s, s * 0.34, 1);
        chargeRingMatRef.current.opacity = 0.25 + (1 - pulse) * 0.65;
      }
    }

    // Combo Tier 1+ Fire-Butt flames
    if (fireButtGroupRef.current) {
      const showFire = runner.alive && runner.comboTier >= 1;
      fireButtGroupRef.current.visible = showFire;
      if (showFire) {
        const flicker = 0.85 + Math.sin(t * 36) * 0.24;
        fireButtGroupRef.current.scale.set(flicker, 0.9 + Math.cos(t * 30) * 0.22, 1);
      }
    }

    // Fire-Butt Shield Rescue giant thruster blast!
    if (rescueBlastRef.current) {
      rescueBlastRef.current.visible = isRescuing;
      if (isRescuing) {
        const s = 1.4 + Math.sin(t * 48) * 0.35;
        rescueBlastRef.current.scale.set(s, s, 1);
      }
    }

    // Combo Tier 2+ Spinning Wind-Fire Wheels under both feet
    const showWheels = runner.alive && runner.comboTier >= 2;
    if (leftWheelRef.current && rightWheelRef.current) {
      leftWheelRef.current.visible = showWheels;
      rightWheelRef.current.visible = showWheels;
      if (showWheels) {
        leftWheelRef.current.rotation.z -= dt * 16;
        rightWheelRef.current.rotation.z -= dt * 16;
      }
    }

    // Combo Tier 3 Boombox Rocket Pack & 5-color Rainbow Trail
    const showRocket = runner.alive && runner.comboTier >= 3;
    if (rocketPackRef.current) {
      rocketPackRef.current.visible = showRocket;
    }
    if (rainbowTrailRef.current) {
      rainbowTrailRef.current.visible = showRocket;
      if (showRocket) {
        rainbowTrailRef.current.scale.x = runner.state === 'jumping' ? 1.55 : 0.95;
      }
    }

    // Slapstick props: Coyote "危" sign, edge-scrape claw marks, storm cloud
    if (coyoteSignRef.current) {
      coyoteSignRef.current.visible =
        isDying && runner.deathReason === 'midair-coyote' && runner.stateTimerSec < 0.5;
    }
    if (scratchMarksRef.current) {
      scratchMarksRef.current.visible = isDying && runner.deathReason === 'edge-scrape';
    }
    if (stormCloudRef.current) {
      const showCloud =
        (runner.stormWarningSec !== null && runner.alive) ||
        (isDying && runner.deathReason === 'storm-swept');
      stormCloudRef.current.visible = showCloud;
      if (showCloud) {
        stormCloudRef.current.position.set(
          -1.05 + Math.sin(t * 8) * 0.12,
          1.95 + Math.cos(t * 6) * 0.1,
          0.25,
        );
      }
    }
  });

  return (
    <group ref={rootRef} position={[runner.worldX, runner.worldY, runner.laneOffsetZ]}>
      {/* Concentric Soundwave Charge Ring Under Feet */}
      <mesh
        ref={chargeRingRef}
        geometry={geoms.ring}
        position={[0, 0.05, -0.05]}
        visible={false}
      >
        <meshBasicMaterial
          ref={chargeRingMatRef}
          color={runner.accentColor}
          transparent
          opacity={0.7}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Player Color Floor Ring Marker */}
      <mesh geometry={geoms.ring} position={[0, 0.03, -0.04]} scale={[0.56, 0.19, 1]}>
        <meshBasicMaterial
          color={runner.accentColor}
          transparent
          opacity={0.92}
          toneMapped={false}
        />
      </mesh>

      {/* Main Squash-and-Stretch Chibi Rig (feet anchored at local y = 0) */}
      <group ref={bodyRigRef}>
        {/* Tier 3 Rainbow Sonic Trail behind jumper */}
        <group ref={rainbowTrailRef} position={[-1.15, 0.85, -0.18]} visible={false}>
          {RAINBOW_COLORS.map((c, idx) => (
            <mesh
              key={c}
              geometry={geoms.ribbon}
              position={[0, (2 - idx) * 0.115, 0]}
            >
              <meshBasicMaterial color={c} transparent opacity={0.86} toneMapped={false} />
            </mesh>
          ))}
        </group>

        {/* Tier 3 Retro Boombox Jetpack */}
        <group ref={rocketPackRef} position={[-0.48, 0.72, -0.1]} rotation={[0, 0, 0.15]} visible={false}>
          <mesh geometry={geoms.pack}>
            <meshBasicMaterial color="#3A2313" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[0, 0.13, 0.02]} scale={[0.13, 0.13, 1]}>
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[0, -0.13, 0.02]} scale={[0.13, 0.13, 1]}>
            <meshBasicMaterial color="#3CCBE0" toneMapped={false} />
          </mesh>
        </group>

        {/* Tier 1+ Burning Butt Flames ("屁股着火") */}
        <group
          ref={fireButtGroupRef}
          position={[-0.44, 0.56, -0.06]}
          rotation={[0, 0, Math.PI * 0.58]}
          visible={false}
        >
          <mesh geometry={geoms.flameOuter}>
            <meshBasicMaterial color="#FF6B35" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.flameInner} position={[0, 0.05, 0.02]}>
            <meshBasicMaterial color="#FFD426" toneMapped={false} />
          </mesh>
        </group>

        {/* Fire-Butt Shield Rescue Giant Flame Jet */}
        <group
          ref={rescueBlastRef}
          position={[-0.55, 0.5, -0.04]}
          rotation={[0, 0, Math.PI * 0.52]}
          visible={false}
        >
          <mesh geometry={geoms.flameOuter} scale={[1.6, 2.2, 1]}>
            <meshBasicMaterial color="#FF4D00" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.flameInner} scale={[1.4, 2.0, 1]} position={[0, 0.08, 0.03]}>
            <meshBasicMaterial color="#FFF066" toneMapped={false} />
          </mesh>
        </group>

        {/* Tier 2+ Spinning Wind-Fire Wheels Under Both Feet ("脚踩风火飞轮") */}
        <mesh
          ref={leftWheelRef}
          geometry={geoms.wheel}
          position={[-0.26, 0.12, 0.08]}
          visible={false}
        >
          <meshBasicMaterial color="#FF6B35" toneMapped={false} />
        </mesh>
        <mesh
          ref={rightWheelRef}
          geometry={geoms.wheel}
          position={[0.26, 0.12, 0.08]}
          visible={false}
        >
          <meshBasicMaterial color="#FFD426" toneMapped={false} />
        </mesh>

        {/* Chibi Legs */}
        <group ref={leftLegRef} position={[-0.22, 0.2, 0]}>
          <mesh geometry={geoms.leg}>
            <meshBasicMaterial
              color={palette.accent}
              transparent={ghostOpacity < 1}
              opacity={ghostOpacity}
              toneMapped={false}
            />
          </mesh>
        </group>
        <group ref={rightLegRef} position={[0.22, 0.2, 0]}>
          <mesh geometry={geoms.leg}>
            <meshBasicMaterial
              color={palette.accent}
              transparent={ghostOpacity < 1}
              opacity={ghostOpacity}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Chibi Body & Belly */}
        <mesh geometry={geoms.body} position={[0, 0.62, 0]}>
          <meshBasicMaterial
            color={palette.body}
            transparent={ghostOpacity < 1}
            opacity={ghostOpacity}
            toneMapped={false}
          />
        </mesh>
        <mesh geometry={geoms.circle} position={[0.06, 0.58, 0.03]} scale={[0.29, 0.27, 1]}>
          <meshBasicMaterial
            color={palette.belly}
            transparent={ghostOpacity < 1}
            opacity={ghostOpacity}
            toneMapped={false}
          />
        </mesh>

        {/* Chibi Head */}
        <group position={[0.04, 1.24, 0.06]}>
          {/* Species-specific Ears / Ossicones */}
          {runner.animal === 'rabbit' ? (
            <>
              <mesh geometry={geoms.rabbitEar} position={[-0.24, 0.62, -0.04]} rotation={[0, 0, 0.14]}>
                <meshBasicMaterial color={palette.body} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.rabbitEar} position={[0.24, 0.62, -0.04]} rotation={[0, 0, -0.14]}>
                <meshBasicMaterial color={palette.body} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.rabbitEar} position={[-0.24, 0.6, -0.02]} scale={[0.52, 0.72, 1]} rotation={[0, 0, 0.14]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.rabbitEar} position={[0.24, 0.6, -0.02]} scale={[0.52, 0.72, 1]} rotation={[0, 0, -0.14]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
            </>
          ) : runner.animal === 'elephant' ? (
            <>
              <mesh geometry={geoms.circle} position={[-0.56, 0.06, -0.05]} scale={[0.36, 0.42, 1]}>
                <meshBasicMaterial color={palette.body} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[0.56, 0.06, -0.05]} scale={[0.36, 0.42, 1]}>
                <meshBasicMaterial color={palette.body} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[-0.54, 0.06, -0.03]} scale={[0.2, 0.25, 1]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[0.54, 0.06, -0.03]} scale={[0.2, 0.25, 1]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
            </>
          ) : (
            <>
              <mesh geometry={geoms.circle} position={[-0.38, 0.36, -0.04]} scale={[0.21, 0.21, 1]}>
                <meshBasicMaterial color={palette.accent} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[0.38, 0.36, -0.04]} scale={[0.21, 0.21, 1]}>
                <meshBasicMaterial color={palette.accent} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[-0.38, 0.36, -0.02]} scale={[0.11, 0.11, 1]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
              <mesh geometry={geoms.circle} position={[0.38, 0.36, -0.02]} scale={[0.11, 0.11, 1]}>
                <meshBasicMaterial color={palette.earInner} toneMapped={false} />
              </mesh>
            </>
          )}

          {/* Head Silhouette */}
          <mesh geometry={geoms.head}>
            <meshBasicMaterial
              color={palette.body}
              transparent={ghostOpacity < 1}
              opacity={ghostOpacity}
              toneMapped={false}
            />
          </mesh>

          {/* Muzzle Patch */}
          <mesh geometry={geoms.circle} position={[0.04, -0.12, 0.03]} scale={[0.29, 0.2, 1]}>
            <meshBasicMaterial color={palette.belly} toneMapped={false} />
          </mesh>

          {/* Shared Expressive CartoonFaceRig */}
          <CartoonFaceRig
            frameRef={faceSnapRef}
            position={[0.04, 0.02, 0.12]}
            scale={0.62}
            eyeSpread={0.34}
            eyeY={0.14}
            mouthY={-0.2}
            cheekSpread={0.48}
            cheekY={-0.06}
            cheekColor={palette.cheek}
            calmMouthStyle={palette.buckTeeth ? 'omega' : 'smile'}
            showBuckTeeth={palette.buckTeeth}
            mouthScaleMultiplier={1.15}
          />
        </group>

        {/* Coyote Midair "危" Warning Sign */}
        <group ref={coyoteSignRef} position={[0.78, 1.32, 0.2]} visible={false}>
          <mesh geometry={geoms.signBoard}>
            <meshBasicMaterial color="#FFF3C8" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[0, 0.06, 0.02]} scale={[0.09, 0.12, 1]}>
            <meshBasicMaterial color="#FF4D00" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[0, -0.12, 0.02]} scale={[0.05, 0.05, 1]}>
            <meshBasicMaterial color="#FF4D00" toneMapped={false} />
          </mesh>
        </group>

        {/* Edge-Scrape Claw Marks */}
        <group ref={scratchMarksRef} position={[0.45, 0.8, 0.16]} visible={false}>
          <mesh geometry={geoms.scratch} position={[-0.08, 0, 0]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.scratch} position={[0.08, 0.05, 0]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Overhead Player Capsule Nameplate (Spec §4.4: P1 主驾 42.6m) */}
      {nameplateTex && runner.alive && (
        <sprite position={[0.04, 2.22, 0.24]} scale={[1.95, 0.46, 1]}>
          <spriteMaterial map={nameplateTex} transparent depthWrite={false} toneMapped={false} />
        </sprite>
      )}

      {/* Grumpy Storm Cloud for 10m Lag Warning & Storm-Swept Elimination */}
      <group ref={stormCloudRef} position={[-1.05, 1.95, 0.25]} visible={false}>
        <mesh geometry={geoms.circle} position={[-0.36, 0, 0]} scale={[0.38, 0.34, 1]}>
          <meshBasicMaterial color="#585272" toneMapped={false} />
        </mesh>
        <mesh geometry={geoms.circle} position={[0, 0.12, 0.01]} scale={[0.46, 0.42, 1]}>
          <meshBasicMaterial color="#46405E" toneMapped={false} />
        </mesh>
        <mesh geometry={geoms.circle} position={[0.38, 0, 0]} scale={[0.36, 0.32, 1]}>
          <meshBasicMaterial color="#585272" toneMapped={false} />
        </mesh>
        {/* Golden Lightning Bolt */}
        <mesh geometry={geoms.flameInner} position={[0, -0.58, 0.03]} rotation={[0, 0, Math.PI]}>
          <meshBasicMaterial color="#FFD426" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
