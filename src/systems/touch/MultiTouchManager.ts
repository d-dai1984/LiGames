export type TouchZone = 'driver-left' | 'passenger-right' | 'center';

export interface ActiveTouchPoint {
  id: number;
  clientX: number;
  clientY: number;
  /** Normalized stage position in [0, 1] left-to-right */
  normX: number;
  /** Normalized stage position in [0, 1] top-to-bottom */
  normY: number;
  /** WebGL NDC X in [-1, 1] */
  ndcX: number;
  /** WebGL NDC Y in [-1, 1] (up is +1) */
  ndcY: number;
  /** Instantaneous normalized velocity (units/sec) */
  vx: number;
  vy: number;
  zone: TouchZone;
  startedAt: number;
  updatedAt: number;
}

export interface TouchZoneCounts {
  total: number;
  driverLeft: number;
  passengerRight: number;
  center: number;
}

export interface PointerSampleInput {
  pointerId: number;
  clientX: number;
  clientY: number;
  timestampMs?: number;
}

export interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MAX_ACTIVE_POINTERS = 10;

/**
 * Classifies a touch point into driver-left / passenger-right on ultrawide panoramic screens
 * (aspect >= 2.4, such as 29" 6K 32:9 or Li ONE 16.2"), or 'center' on standard single screens.
 */
export function classifyTouchZone(normX: number, stageAspect: number): TouchZone {
  if (stageAspect >= 2.4) {
    return normX < 0.5 ? 'driver-left' : 'passenger-right';
  }
  return 'center';
}

export class MultiTouchManager {
  private readonly pointers = new Map<number, ActiveTouchPoint>();
  private readonly listeners = new Set<() => void>();

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  handlePointerDown(input: PointerSampleInput, rect: StageRect): void {
    if (this.pointers.size >= MAX_ACTIVE_POINTERS && !this.pointers.has(input.pointerId)) {
      return;
    }
    const now = input.timestampMs ?? performance.now();
    const point = this.buildPoint(input, rect, now, null);
    this.pointers.set(input.pointerId, point);
    this.emit();
  }

  handlePointerMove(input: PointerSampleInput, rect: StageRect): void {
    const prev = this.pointers.get(input.pointerId);
    if (!prev) {
      return;
    }
    const now = input.timestampMs ?? performance.now();
    const next = this.buildPoint(input, rect, now, prev);
    this.pointers.set(input.pointerId, next);
    this.emit();
  }

  handlePointerUp(pointerId: number): void {
    if (this.pointers.delete(pointerId)) {
      this.emit();
    }
  }

  clear(): void {
    if (this.pointers.size > 0) {
      this.pointers.clear();
      this.emit();
    }
  }

  getActivePoints(): ActiveTouchPoint[] {
    return Array.from(this.pointers.values());
  }

  getZoneCounts(): TouchZoneCounts {
    let driverLeft = 0;
    let passengerRight = 0;
    let center = 0;
    for (const point of this.pointers.values()) {
      if (point.zone === 'driver-left') driverLeft += 1;
      else if (point.zone === 'passenger-right') passengerRight += 1;
      else center += 1;
    }
    return {
      total: this.pointers.size,
      driverLeft,
      passengerRight,
      center,
    };
  }

  attach(element: HTMLElement): () => void {
    const getRect = (): StageRect => {
      const domRect = element.getBoundingClientRect();
      return {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
      };
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') {
        return;
      }
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or unsupported capture can safely be ignored
      }
      this.handlePointerDown(
        {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          timestampMs: event.timeStamp,
        },
        getRect(),
      );
    };

    const onMove = (event: PointerEvent) => {
      if (!this.pointers.has(event.pointerId)) {
        return;
      }
      this.handlePointerMove(
        {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          timestampMs: event.timeStamp,
        },
        getRect(),
      );
    };

    const onEnd = (event: PointerEvent) => {
      this.handlePointerUp(event.pointerId);
    };

    const onContextMenu = (event: Event) => {
      event.preventDefault();
    };

    element.addEventListener('pointerdown', onDown, { passive: true });
    element.addEventListener('pointermove', onMove, { passive: true });
    element.addEventListener('pointerup', onEnd, { passive: true });
    element.addEventListener('pointercancel', onEnd, { passive: true });
    element.addEventListener('lostpointercapture', onEnd, { passive: true });
    element.addEventListener('contextmenu', onContextMenu);

    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onEnd);
      element.removeEventListener('pointercancel', onEnd);
      element.removeEventListener('lostpointercapture', onEnd);
      element.removeEventListener('contextmenu', onContextMenu);
      this.clear();
    };
  }

  private buildPoint(
    input: PointerSampleInput,
    rect: StageRect,
    now: number,
    prev: ActiveTouchPoint | null,
  ): ActiveTouchPoint {
    const safeWidth = Math.max(1, rect.width);
    const safeHeight = Math.max(1, rect.height);
    const normX = Math.max(0, Math.min(1, (input.clientX - rect.left) / safeWidth));
    const normY = Math.max(0, Math.min(1, (input.clientY - rect.top) / safeHeight));
    const ndcX = normX * 2 - 1;
    const ndcY = 1 - normY * 2;
    const aspect = safeWidth / safeHeight;

    let vx = 0;
    let vy = 0;
    if (prev) {
      const dtSec = Math.max(0.001, (now - prev.updatedAt) / 1000);
      vx = (normX - prev.normX) / dtSec;
      vy = (normY - prev.normY) / dtSec;
    }

    return {
      id: input.pointerId,
      clientX: input.clientX,
      clientY: input.clientY,
      normX,
      normY,
      ndcX,
      ndcY,
      vx,
      vy,
      zone: classifyTouchZone(normX, aspect),
      startedAt: prev ? prev.startedAt : now,
      updatedAt: now,
    };
  }
}

export const multiTouchManager = new MultiTouchManager();
