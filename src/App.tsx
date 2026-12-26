import { useEffect, useRef, useState } from 'react';
import { PhoneMicController } from './apps/phone-mic/PhoneMicController';
import { getCockpitApp } from './apps/registry';
import { CockpitDevOverlay } from './components/CockpitDevOverlay';
import { isDebugModeEnabled } from './config/debugMode';
import { getScreenPreset } from './config/screenPresets';
import {
  transientTouches,
  useCockpitStore,
} from './store/useCockpitStore';
import { useGameCatalogStore } from './store/useGameCatalogStore';
import { multiTouchManager } from './systems/touch/MultiTouchManager';
import { useFullscreenMode } from './utils/fullscreen';

interface BoxSize {
  width: number;
  height: number;
}

function getPhoneRoleRoom(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('role') === 'phone') {
    const raw = (params.get('room') ?? '').trim().toUpperCase();
    return /^[A-Z0-9]{4,12}$/.test(raw) ? raw : 'DEFAULT';
  }
  return null;
}

function CockpitShell() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const activeAppId = useCockpitStore((s) => s.activeAppId);
  const presetId = useCockpitStore((s) => s.presetId);
  const simulateSystemBars = useCockpitStore((s) => s.simulateSystemBars);
  const setViewportSize = useCockpitStore((s) => s.setViewportSize);
  const setTouchCounts = useCockpitStore((s) => s.setTouchCounts);

  const dynamicApp = useGameCatalogStore((s) => s.resolveGameById(activeAppId));
  const activeApp = dynamicApp ?? getCockpitApp(activeAppId);
  const ActiveAppComponent = activeApp.Component;
  const { isFullscreen } = useFullscreenMode();
  const debugMode = isDebugModeEnabled(
    typeof window !== 'undefined' ? window.location.search : '',
  );

  const [hostSize, setHostSize] = useState<BoxSize>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 810,
  }));

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setHostSize({
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      });
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const isSimulated = presetId !== 'native-responsive';
  const effectiveSimulated = isSimulated && !isFullscreen;
  const preset = getScreenPreset(presetId);

  let frameWidth = hostSize.width;
  let frameHeight = hostSize.height;

  if (effectiveSimulated) {
    const maxW = Math.max(320, hostSize.width - 32);
    const maxH = Math.max(200, hostSize.height - 32);
    const targetAspect = preset.aspectRatio;

    if (maxW / maxH >= targetAspect) {
      frameHeight = maxH;
      frameWidth = Math.round(maxH * targetAspect);
    } else {
      frameWidth = maxW;
      frameHeight = Math.round(maxW / targetAspect);
    }
  }

  useEffect(() => {
    setViewportSize(frameWidth, frameHeight);
  }, [frameWidth, frameHeight, setViewportSize]);

  // Attach 180Hz multi-touch capture only when the active app requests full-stage game input
  useEffect(() => {
    if (!activeApp.usesStageMultiTouch) {
      transientTouches.current = [];
      setTouchCounts({ total: 0, driverLeft: 0, passengerRight: 0, center: 0 });
      return;
    }

    const surface = stageRef.current;
    if (!surface) return;

    const detach = multiTouchManager.attach(surface);
    const unsub = multiTouchManager.onChange(() => {
      transientTouches.current = multiTouchManager.getActivePoints();
      setTouchCounts(multiTouchManager.getZoneCounts());
    });

    return () => {
      unsub();
      detach();
      transientTouches.current = [];
      setTouchCounts({ total: 0, driverLeft: 0, passengerRight: 0, center: 0 });
    };
  }, [activeApp.usesStageMultiTouch, setTouchCounts]);

  return (
    <main ref={hostRef} className="cockpit-host">
      <div
        className={[
          'cockpit-screen-frame',
          isSimulated ? 'simulated' : '',
          simulateSystemBars ? 'with-system-bars' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-debug-mode={debugMode ? 'true' : 'false'}
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        style={{
          width: effectiveSimulated ? `${frameWidth}px` : '100%',
          height: effectiveSimulated ? `${frameHeight}px` : '100%',
        }}
      >
        <div
          ref={stageRef}
          className={activeApp.usesStageMultiTouch ? 'cockpit-stage-surface' : undefined}
          style={
            activeApp.usesStageMultiTouch
              ? undefined
              : { position: 'absolute', inset: 0 }
          }
        >
          <ActiveAppComponent />
        </div>

        {simulateSystemBars && (
          <>
            <div className="sim-status-bar">
              <span>P 驻车 · 理想智能空间</span>
              <span>5G · 24°C · 19:40</span>
            </div>
            <div className="sim-bottom-dock">
              <span>主驾 23°C</span>
              <span>⌂ 首页 · 导航 · 音乐 · 应用</span>
              <span>副驾 24°C</span>
            </div>
          </>
        )}

        {debugMode && <CockpitDevOverlay />}
      </div>
    </main>
  );
}

export function App() {
  const phoneRoomId = getPhoneRoleRoom();
  if (phoneRoomId !== null) {
    return <PhoneMicController roomId={phoneRoomId} />;
  }
  return <CockpitShell />;
}

export default App;
