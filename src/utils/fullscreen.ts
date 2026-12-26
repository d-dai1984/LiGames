interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitHTMLElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function getNativeFullscreenElement(
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): Element | null {
  if (!doc) return null;
  const wkDoc = doc as WebkitDocument;
  return wkDoc.fullscreenElement ?? wkDoc.webkitFullscreenElement ?? null;
}

export function isNativeFullscreenSupported(
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): boolean {
  if (!doc || !doc.documentElement) return false;
  const wkDoc = doc as WebkitDocument;
  const el = doc.documentElement as WebkitHTMLElement;

  const hasStandard =
    typeof el.requestFullscreen === 'function' &&
    wkDoc.fullscreenEnabled !== false;
  const hasWebkit =
    typeof el.webkitRequestFullscreen === 'function' &&
    wkDoc.webkitFullscreenEnabled !== false;

  return hasStandard || hasWebkit;
}

export async function requestElementFullscreen(
  target: HTMLElement | undefined = typeof document !== 'undefined'
    ? document.documentElement
    : undefined,
): Promise<boolean> {
  if (!target) return false;
  const el = target as WebkitHTMLElement;

  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function exitDocumentFullscreen(
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): Promise<boolean> {
  if (!doc) return false;
  const wkDoc = doc as WebkitDocument;

  try {
    if (typeof wkDoc.exitFullscreen === 'function' && wkDoc.fullscreenElement) {
      await wkDoc.exitFullscreen();
      return true;
    }
    if (
      typeof wkDoc.webkitExitFullscreen === 'function' &&
      wkDoc.webkitFullscreenElement
    ) {
      await wkDoc.webkitExitFullscreen();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface FullscreenScaleMetrics {
  scale: number;
  virtualWidth: number;
  virtualHeight: number;
}

const FULLSCREEN_REF_WIDTH = 1200;
const FULLSCREEN_REF_HEIGHT = 700;
const FULLSCREEN_MAX_SCALE = 3.2;

export function computeFullscreenScaleMetrics(
  viewportWidth: number,
  viewportHeight: number,
): FullscreenScaleMetrics {
  const safeW = Math.max(1, Math.round(viewportWidth));
  const safeH = Math.max(1, Math.round(viewportHeight));

  if (safeW < 768 || safeH < 420) {
    return { scale: 1, virtualWidth: safeW, virtualHeight: safeH };
  }

  const rawScale = Math.min(
    safeW / FULLSCREEN_REF_WIDTH,
    safeH / FULLSCREEN_REF_HEIGHT,
  );
  const scale = Math.min(FULLSCREEN_MAX_SCALE, Math.max(1, rawScale));

  if (scale <= 1.001) {
    return { scale: 1, virtualWidth: safeW, virtualHeight: safeH };
  }

  return {
    scale,
    virtualWidth: safeW / scale,
    virtualHeight: Math.floor(safeH / scale + 1e-6),
  };
}

export function subscribeFullscreenChange(
  callback: () => void,
  doc: Document | undefined = typeof document !== 'undefined'
    ? document
    : undefined,
): () => void {
  if (!doc) return () => {};
  doc.addEventListener('fullscreenchange', callback);
  doc.addEventListener('webkitfullscreenchange', callback);
  return () => {
    doc.removeEventListener('fullscreenchange', callback);
    doc.removeEventListener('webkitfullscreenchange', callback);
  };
}
