import { Canvas } from '@react-three/fiber';
import type { QualityTier } from '../config/screenPresets';
import { useCockpitStore } from '../store/useCockpitStore';
import { AdaptiveQuality } from '../systems/performance/AdaptiveQuality';
import { PanoramicCamera } from './PanoramicCamera';
import { ReadyStageScene } from './ReadyStageScene';

const QUALITY_DPR_MAP: Record<QualityTier, [number, number]> = {
  high: [1, 2],
  medium: [1, 1.5],
  low: [1, 1],
};

export function GameCanvas() {
  const effectiveQuality = useCockpitStore((state) => state.effectiveQuality);
  const dpr = QUALITY_DPR_MAP[effectiveQuality];
  const enableShadows = effectiveQuality !== 'low';

  return (
    <Canvas
      shadows={enableShadows}
      dpr={dpr}
      camera={{ position: [0, 3.3, 8.8], fov: 45, near: 0.1, far: 120 }}
      gl={{
        antialias: effectiveQuality !== 'low',
        powerPreference: 'high-performance',
        alpha: false,
      }}
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <PanoramicCamera baseVerticalFovDeg={45} />
      <AdaptiveQuality />

      <ambientLight intensity={0.45} />
      <directionalLight
        position={[6, 10, 7]}
        intensity={1.35}
        castShadow={enableShadows}
        shadow-mapSize-width={effectiveQuality === 'high' ? 1024 : 512}
        shadow-mapSize-height={effectiveQuality === 'high' ? 1024 : 512}
      />
      <pointLight position={[-7, 4, 2]} intensity={0.8} color="#38f2c2" />
      <pointLight position={[7, 4, 2]} intensity={0.8} color="#ff9d3b" />

      <ReadyStageScene />
    </Canvas>
  );
}
