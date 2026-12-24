import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeAdaptiveCameraFov,
  DEFAULT_BASE_VFOV_DEG,
} from '../systems/viewport/cameraMath';

interface PanoramicCameraProps {
  baseVerticalFovDeg?: number;
}

export function PanoramicCamera({
  baseVerticalFovDeg = DEFAULT_BASE_VFOV_DEG,
}: PanoramicCameraProps): null {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const aspect = size.width / Math.max(1, size.height);
    const metrics = computeAdaptiveCameraFov(aspect, baseVerticalFovDeg);
    let verticalFovDeg = metrics.verticalFovDeg;
    if (aspect < 1.0) {
      const t = Math.max(0, Math.min(1, (aspect - 0.75) / 0.25));
      const portraitCap = 58 + t * (metrics.verticalFovDeg - 58);
      verticalFovDeg = Math.min(metrics.verticalFovDeg, portraitCap);
    }
    camera.fov = verticalFovDeg;
    camera.aspect = metrics.aspect;
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, baseVerticalFovDeg]);

  return null;
}
