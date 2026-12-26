import { useEffect, useMemo, useRef, type JSX } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clampFrameDelta } from '../../../systems/viewport/cameraMath';
import type { ParkourBlock } from '../parkourEngine';

export interface PlayfulBlockMeshProps {
  block: ParkourBlock;
}

const BRICK_COLORS = [
  { body: '#FF6B35', lip: '#D94E1F', top: '#FF8A5C' },
  { body: '#1689FC', lip: '#0D6DD6', top: '#4BA4FF' },
  { body: '#88C417', lip: '#62940B', top: '#A8DC3B' },
  { body: '#FF6B9D', lip: '#D8487C', top: '#FF92B7' },
  { body: '#A855F7', lip: '#7E22CE', top: '#C084FC' },
] as const;

function createRoundedBoxShape(w: number, h: number, r: number): THREE.ShapeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.45, hh * 0.45);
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

/**
 * Procedural 2.5D flat-vector playful cartoon block standing with its landing surface at y = 0.
 */
export function PlayfulBlockMesh({ block }: PlayfulBlockMeshProps): JSX.Element {
  const rootRef = useRef<THREE.Group>(null);
  const vinylDiscRef = useRef<THREE.Group>(null);
  const bullseyeRingRef = useRef<THREE.Mesh>(null);
  const bullseyeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wobblePhaseRef = useRef(0);

  const blockHeight = 2.05;
  const w = block.width;

  const geoms = useMemo(() => {
    const body = createRoundedBoxShape(w, blockHeight, 0.24);
    const lip = createRoundedBoxShape(w, 0.34, 0.16);
    const topCap = createRoundedBoxShape(w - 0.08, 0.26, 0.13);
    const jellyCap = createRoundedBoxShape(w * 0.7, 0.28, 0.14); // Exact 70% caramel anti-slip top!
    const stud = createRoundedBoxShape(0.32, 0.14, 0.06);
    const circle = new THREE.CircleGeometry(1, 20);
    const ring = new THREE.RingGeometry(0.75, 1.0, 32);
    const coolerBand = new THREE.PlaneGeometry(w - 0.12, 0.26);
    const latch = createRoundedBoxShape(0.28, 0.36, 0.08);
    return {
      body,
      lip,
      topCap,
      jellyCap,
      stud,
      circle,
      ring,
      coolerBand,
      latch,
    };
  }, [w]);

  useEffect(() => {
    return () => {
      geoms.body.dispose();
      geoms.lip.dispose();
      geoms.topCap.dispose();
      geoms.jellyCap.dispose();
      geoms.stud.dispose();
      geoms.circle.dispose();
      geoms.ring.dispose();
      geoms.coolerBand.dispose();
      geoms.latch.dispose();
    };
  }, [geoms]);

  useFrame((_, rawDelta) => {
    const dt = clampFrameDelta(rawDelta);
    wobblePhaseRef.current += dt;

    if (rootRef.current) {
      const sq = Math.max(0, Math.min(0.45, block.squash));
      const jellyWobble =
        block.archetype === 'jelly-pudding'
          ? Math.sin(wobblePhaseRef.current * 8 + block.index) * (0.025 + sq * 0.16)
          : 0;
      const sx = 1 + sq * 0.26 + jellyWobble;
      const sy = 1 - sq * 0.24 - jellyWobble * 0.7;
      rootRef.current.scale.set(sx, sy, 1);
      // Anchor bottom-to-top squash so the landing top moves slightly downward during charge
      rootRef.current.position.set(block.x, -sq * 0.22, -0.45);
    }

    if (vinylDiscRef.current) {
      vinylDiscRef.current.rotation.z -= dt * 3.2;
    }

    if (bullseyeRingRef.current && bullseyeMatRef.current) {
      const p = block.bullseyePulse;
      bullseyeRingRef.current.visible = p > 0.02;
      if (p > 0.02) {
        const expand = 0.4 + (1 - p) * 1.4;
        bullseyeRingRef.current.scale.set(expand, expand * 0.34, 1);
        bullseyeMatRef.current.opacity = p * 0.85;
      }
    }
  });

  const brickPalette = BRICK_COLORS[block.accentHueIndex % BRICK_COLORS.length];

  return (
    <group ref={rootRef} position={[block.x, 0, -0.45]}>
      {/* Ground grass shadow */}
      <mesh
        geometry={geoms.circle}
        position={[0, -blockHeight - 0.08, -0.18]}
        scale={[w * 0.62, 0.22, 1]}
      >
        <meshBasicMaterial color="#5A960C" toneMapped={false} />
      </mesh>

      {/* Archetype 1: Toy Brick */}
      {block.archetype === 'toy-brick' && (
        <group position={[0, -blockHeight * 0.5, 0]}>
          <mesh geometry={geoms.body}>
            <meshBasicMaterial color={brickPalette.body} toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.lip} position={[0, -blockHeight * 0.5 + 0.17, 0.02]}>
            <meshBasicMaterial color={brickPalette.lip} toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.topCap} position={[0, blockHeight * 0.5 - 0.13, 0.03]}>
            <meshBasicMaterial color={brickPalette.top} toneMapped={false} />
          </mesh>
          {[-0.32, 0, 0.32].map((ratio, idx) => (
            <mesh
              key={idx}
              geometry={geoms.stud}
              position={[w * ratio, blockHeight * 0.5 + 0.04, 0.02]}
            >
              <meshBasicMaterial color={brickPalette.top} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}

      {/* Archetype 2: Swiss Cheese Wedge */}
      {block.archetype === 'cheese-wedge' && (
        <group position={[0, -blockHeight * 0.5, 0]}>
          <mesh geometry={geoms.body}>
            <meshBasicMaterial color="#F7C331" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.lip} position={[0, -blockHeight * 0.5 + 0.17, 0.02]}>
            <meshBasicMaterial color="#D69C0D" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.topCap} position={[0, blockHeight * 0.5 - 0.13, 0.03]}>
            <meshBasicMaterial color="#FFE169" toneMapped={false} />
          </mesh>
          {/* Cartoon Cheese Craters */}
          <mesh geometry={geoms.circle} position={[-w * 0.24, 0.18, 0.04]} scale={[0.2, 0.2, 1]}>
            <meshBasicMaterial color="#E09F1F" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[w * 0.22, -0.22, 0.04]} scale={[0.26, 0.26, 1]}>
            <meshBasicMaterial color="#E09F1F" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[0.04, 0.38, 0.04]} scale={[0.13, 0.13, 1]}>
            <meshBasicMaterial color="#E09F1F" toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Archetype 3: Retro Vinyl Speaker */}
      {block.archetype === 'vinyl-speaker' && (
        <group position={[0, -blockHeight * 0.5, 0]}>
          <mesh geometry={geoms.body}>
            <meshBasicMaterial color="#4D3222" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.lip} position={[0, -blockHeight * 0.5 + 0.17, 0.02]}>
            <meshBasicMaterial color="#3A2313" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.topCap} position={[0, blockHeight * 0.5 - 0.13, 0.03]}>
            <meshBasicMaterial color="#FBF8EE" toneMapped={false} />
          </mesh>
          {/* Spinning Vinyl Turntable Emblem on Front */}
          <group ref={vinylDiscRef} position={[0, -0.05, 0.05]}>
            <mesh geometry={geoms.circle} scale={[0.56, 0.56, 1]}>
              <meshBasicMaterial color="#241914" toneMapped={false} />
            </mesh>
            <mesh geometry={geoms.ring} scale={[0.42, 0.42, 1]}>
              <meshBasicMaterial color="#4B3A33" toneMapped={false} />
            </mesh>
            <mesh geometry={geoms.circle} scale={[0.21, 0.21, 1]}>
              <meshBasicMaterial color="#FF6B35" toneMapped={false} />
            </mesh>
            <mesh geometry={geoms.circle} position={[0.11, 0.06, 0.02]} scale={[0.045, 0.045, 1]}>
              <meshBasicMaterial color="#FFF3C8" toneMapped={false} />
            </mesh>
          </group>
        </group>
      )}

      {/* Archetype 4: Wobbly Caramel Jelly Pudding (Distinct 70% Anti-Slip Caramel Center Cap!) */}
      {block.archetype === 'jelly-pudding' && (
        <group position={[0, -blockHeight * 0.5, 0]}>
          <mesh geometry={geoms.body}>
            <meshBasicMaterial color="#FF9EB5" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.lip} position={[0, -blockHeight * 0.5 + 0.17, 0.02]}>
            <meshBasicMaterial color="#E56B8B" toneMapped={false} />
          </mesh>
          {/* Translucent glossy highlight along jelly edge (slippery zone) */}
          <mesh geometry={geoms.topCap} position={[0, blockHeight * 0.5 - 0.13, 0.02]}>
            <meshBasicMaterial color="#FFC2D1" toneMapped={false} />
          </mesh>
          {/* Inner 70% Dark Caramel Anti-Slip Top Cap */}
          <mesh geometry={geoms.jellyCap} position={[0, blockHeight * 0.5 - 0.08, 0.05]}>
            <meshBasicMaterial color="#7C3F18" toneMapped={false} />
          </mesh>
          {/* Cute caramel drips */}
          <mesh geometry={geoms.circle} position={[-w * 0.22, blockHeight * 0.5 - 0.24, 0.05]} scale={[0.14, 0.19, 1]}>
            <meshBasicMaterial color="#7C3F18" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.circle} position={[w * 0.18, blockHeight * 0.5 - 0.28, 0.05]} scale={[0.12, 0.22, 1]}>
            <meshBasicMaterial color="#7C3F18" toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Archetype 5: Li Auto Camping Cooler */}
      {block.archetype === 'camping-cooler' && (
        <group position={[0, -blockHeight * 0.5, 0]}>
          <mesh geometry={geoms.body}>
            <meshBasicMaterial color="#6ED9C6" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.lip} position={[0, -blockHeight * 0.5 + 0.17, 0.02]}>
            <meshBasicMaterial color="#3AAFA0" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.topCap} position={[0, blockHeight * 0.5 - 0.13, 0.03]}>
            <meshBasicMaterial color="#FBF8EE" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.coolerBand} position={[0, 0.34, 0.04]}>
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
          <mesh geometry={geoms.latch} position={[0, 0.32, 0.06]}>
            <meshBasicMaterial color="#FF6B35" toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Subtle Bullseye Center Marker on Top Surface (y = 0) */}
      <mesh geometry={geoms.circle} position={[0, 0.02, 0.12]} scale={[0.16, 0.06, 1]}>
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} toneMapped={false} />
      </mesh>

      {/* Expanding Golden Bullseye Shockwave Ring */}
      <mesh
        ref={bullseyeRingRef}
        geometry={geoms.ring}
        position={[0, 0.06, 0.16]}
        visible={false}
      >
        <meshBasicMaterial
          ref={bullseyeMatRef}
          color="#FFD426"
          transparent
          opacity={0.8}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
