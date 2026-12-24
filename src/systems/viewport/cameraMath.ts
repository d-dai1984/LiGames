export const REF_ASPECT = 16 / 9;
export const DEFAULT_BASE_VFOV_DEG = 45;

export interface AdaptiveCameraMetrics {
  mode: 'hor-plus' | 'vert-plus';
  aspect: number;
  verticalFovDeg: number;
  horizontalFovDeg: number;
  visibleWidth: number;
  visibleHeight: number;
  safeCenterWidth: number;
  wingWidth: number;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Computes Hor+ / Vert+ hybrid adaptive perspective FOV:
 * - For aspect >= 16:9 (including 29" 6K 32:9 panoramic & Li ONE 3.62:1),
 *   locks vertical FOV so the core 16:9 framing stays identical while expanding horizontal vision (Hor+).
 * - For aspect < 16:9 (narrow split-screen windows), expands vertical FOV so the core 16:9 width
 *   is never cropped horizontally (Vert+).
 */
export function computeAdaptiveCameraFov(
  aspect: number,
  baseVerticalFovDeg = DEFAULT_BASE_VFOV_DEG,
  distance = 10,
): AdaptiveCameraMetrics {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : REF_ASPECT;
  const baseHalfTan = Math.tan((baseVerticalFovDeg * DEG2RAD) / 2);

  let mode: 'hor-plus' | 'vert-plus';
  let verticalFovDeg: number;

  if (safeAspect >= REF_ASPECT) {
    mode = 'hor-plus';
    verticalFovDeg = baseVerticalFovDeg;
  } else {
    mode = 'vert-plus';
    const expandedHalfTan = (baseHalfTan * REF_ASPECT) / safeAspect;
    verticalFovDeg = 2 * Math.atan(expandedHalfTan) * RAD2DEG;
  }

  const vHalfTan = Math.tan((verticalFovDeg * DEG2RAD) / 2);
  const horizontalFovDeg = 2 * Math.atan(vHalfTan * safeAspect) * RAD2DEG;

  const safeDistance = Math.max(0.1, distance);
  const visibleHeight = 2 * safeDistance * vHalfTan;
  const visibleWidth = visibleHeight * safeAspect;
  const baseSafeWidth = 2 * safeDistance * baseHalfTan * REF_ASPECT;
  const safeCenterWidth = Math.min(visibleWidth, baseSafeWidth);
  const wingWidth = Math.max(0, (visibleWidth - safeCenterWidth) / 2);

  return {
    mode,
    aspect: safeAspect,
    verticalFovDeg,
    horizontalFovDeg,
    visibleWidth,
    visibleHeight,
    safeCenterWidth,
    wingWidth,
  };
}

/**
 * Clamps per-frame delta time to prevent physics/animation tunneling across 60Hz, 90Hz, 120Hz,
 * or after browser tab backgrounding / cockpit window switches.
 */
export function clampFrameDelta(deltaSeconds: number, maxDelta = 0.05): number {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
    return 0;
  }
  return Math.min(deltaSeconds, maxDelta);
}
