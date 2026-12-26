import { useEffect, useState } from 'react';
import { COCKPIT_APPS } from '../apps/registry';
import {
  classifyViewportLayout,
  getScreenPreset,
  SCREEN_PRESETS,
  type QualityMode,
  type ScreenPresetId,
} from '../config/screenPresets';
import {
  transientAudio,
  useCockpitStore,
} from '../store/useCockpitStore';
import {
  microphoneEngine,
  type MicCaptureMode,
} from '../systems/audio/MicrophoneEngine';

interface AudioUiReadout {
  volumePct: number;
  displayDb: number;
  pitchHz: number | null;
  triggering: boolean;
  source: string;
}

const LAYOUT_LABELS = {
  'ultrawide-panoramic': '全景超宽 Hor+',
  'standard-wide': '标准宽屏 16:9',
  'compact-split': '紧凑分屏 Vert+',
} as const;

const QUALITY_OPTIONS: Array<{ id: QualityMode; label: string }> = [
  { id: 'auto', label: '自动' },
  { id: 'high', label: '高 · 8797/8295P' },
  { id: 'medium', label: '中 · 8155' },
  { id: 'low', label: '低 · ONE 820A' },
];

export interface CockpitOverlayPlacement {
  isCartoonMode: boolean;
  isCartoonGame: boolean;
  hideTelemetryBar: boolean;
  togglePosition: 'bottom-right' | 'top-right';
}

export function getCockpitOverlayPlacement(
  activeAppId: string,
): CockpitOverlayPlacement {
  const isCartoonGame =
    activeAppId === 'decibel-zoo' || activeAppId === 'voice-jump';
  const isCartoonMode = activeAppId === 'game-hub' || isCartoonGame;
  return {
    isCartoonMode,
    isCartoonGame,
    hideTelemetryBar: isCartoonMode,
    togglePosition: isCartoonGame ? 'bottom-right' : 'top-right',
  };
}

export function CockpitDevOverlay() {
  const activeAppId = useCockpitStore((s) => s.activeAppId);
  const presetId = useCockpitStore((s) => s.presetId);
  const simulateSystemBars = useCockpitStore((s) => s.simulateSystemBars);
  const qualityMode = useCockpitStore((s) => s.qualityMode);
  const effectiveQuality = useCockpitStore((s) => s.effectiveQuality);
  const fps = useCockpitStore((s) => s.fps);
  const estimatedHz = useCockpitStore((s) => s.estimatedHz);
  const viewportWidth = useCockpitStore((s) => s.viewportWidth);
  const viewportHeight = useCockpitStore((s) => s.viewportHeight);
  const micMode = useCockpitStore((s) => s.micMode);
  const micStatus = useCockpitStore((s) => s.micStatus);
  const micError = useCockpitStore((s) => s.micError);
  const noiseFloor = useCockpitStore((s) => s.noiseFloor);
  const calibratingNoise = useCockpitStore((s) => s.calibratingNoise);
  const mockMic = useCockpitStore((s) => s.mockMic);
  const touchCounts = useCockpitStore((s) => s.touchCounts);
  const devPanelOpen = useCockpitStore((s) => s.devPanelOpen);

  const setActiveAppId = useCockpitStore((s) => s.setActiveAppId);
  const setPresetId = useCockpitStore((s) => s.setPresetId);
  const setSimulateSystemBars = useCockpitStore((s) => s.setSimulateSystemBars);
  const setQualityMode = useCockpitStore((s) => s.setQualityMode);
  const setMicMode = useCockpitStore((s) => s.setMicMode);
  const setMicStatus = useCockpitStore((s) => s.setMicStatus);
  const setNoiseFloor = useCockpitStore((s) => s.setNoiseFloor);
  const setCalibratingNoise = useCockpitStore((s) => s.setCalibratingNoise);
  const setMockMic = useCockpitStore((s) => s.setMockMic);
  const toggleDevPanel = useCockpitStore((s) => s.toggleDevPanel);

  const [audioUi, setAudioUi] = useState<AudioUiReadout>({
    volumePct: 0,
    displayDb: 30,
    pitchHz: null,
    triggering: false,
    source: 'idle',
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAudioUi({
        volumePct: Math.round(transientAudio.normalizedVolume * 100),
        displayDb: transientAudio.displayDb,
        pitchHz: transientAudio.pitchHz ? Math.round(transientAudio.pitchHz) : null,
        triggering: transientAudio.isTriggering,
        source: transientAudio.source,
      });
    }, 80);
    return () => window.clearInterval(timer);
  }, []);

  const activePreset = getScreenPreset(presetId);
  const layoutClass = classifyViewportLayout(viewportWidth, viewportHeight);
  const aspectStr = (viewportWidth / Math.max(1, viewportHeight)).toFixed(2);
  const placement = getCockpitOverlayPlacement(activeAppId);
  const isCartoonMode = placement.isCartoonMode;
  const isZooMode = placement.isCartoonGame;
  const isPortraitMobile =
    viewportWidth <= 640 && viewportWidth < viewportHeight;
  const isCompactMobile =
    isPortraitMobile ||
    (viewportHeight <= 470 && viewportWidth <= 1024) ||
    viewportWidth <= 680;
  const isShortCarSim = !isCompactMobile && viewportHeight <= 540;
  const isCarSplitZoo =
    isZooMode &&
    !isCompactMobile &&
    viewportWidth <= 1380 &&
    viewportHeight > 540;

  const handleToggleMic = async () => {
    if (micStatus === 'active') {
      microphoneEngine.stop();
      setMicStatus('idle', null);
      return;
    }
    setMicStatus('starting', null);
    const nextStatus = await microphoneEngine.start(micMode);
    setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
  };

  const handleSwitchMicMode = async (mode: MicCaptureMode) => {
    setMicMode(mode);
    if (micStatus === 'active') {
      const nextStatus = await microphoneEngine.start(mode);
      setMicStatus(nextStatus, microphoneEngine.getErrorMessage());
    }
  };

  const handleCalibrateNoise = async () => {
    if (micStatus !== 'active' || calibratingNoise) return;
    setCalibratingNoise(true);
    const floor = await microphoneEngine.calibrateNoiseFloor(800);
    setNoiseFloor(floor);
    setCalibratingNoise(false);
  };

  const handleToggleMock = () => {
    const nextEnabled = !mockMic.enabled;
    const nextState = { ...mockMic, enabled: nextEnabled };
    microphoneEngine.setMockInput(nextState);
    setMockMic({ enabled: nextEnabled });
  };

  const handleMockVolume = (volume: number) => {
    microphoneEngine.setMockInput({ enabled: true, volume });
    setMockMic({ enabled: true, volume });
  };

  const handleMockPitch = (pitchHz: number) => {
    microphoneEngine.setMockInput({ enabled: true, pitchHz });
    setMockMic({ enabled: true, pitchHz });
  };

  const handlePulseStart = () => {
    microphoneEngine.setMockInput({ enabled: true, volume: 0.92 });
    setMockMic({ enabled: true, volume: 0.92 });
  };

  const handlePulseEnd = () => {
    microphoneEngine.setMockInput({ enabled: true, volume: 0 });
    setMockMic({ enabled: true, volume: 0 });
  };

  return (
    <div className="cockpit-overlay-layer" aria-label="理想座舱多应用顶栏与调试台">
      {/* Top-Left App Switcher + Live Telemetry Strip (hidden on bright cartoon views) */}
      {!isCartoonMode && (
        <div className="cockpit-telemetry-pill">
          <div className="cockpit-app-switcher">
            {COCKPIT_APPS.map((app) => (
              <button
                key={app.id}
                type="button"
                className={`app-switch-btn ${app.id === activeAppId ? 'active' : ''}`}
                onClick={() => setActiveAppId(app.id)}
              >
                {app.shortTitle}
              </button>
            ))}
          </div>

          <span className="telemetry-chip">{activePreset.shortLabel}</span>
          <span className="telemetry-chip">
            {viewportWidth}×{viewportHeight} ({aspectStr}:1 · {LAYOUT_LABELS[layoutClass]})
          </span>
          <span className="telemetry-chip">
            {fps} FPS / {estimatedHz}Hz
          </span>
          {activeAppId === 'hardware-stage' && (
            <span className="telemetry-chip">
              触控 {touchCounts.total}指
              {layoutClass === 'ultrawide-panoramic'
                ? ` (主${touchCounts.driverLeft}/副${touchCounts.passengerRight})`
                : ''}
            </span>
          )}
        </div>
      )}

      {/* Toggle Button: compact icon on mobile, >= 56px pill on car/desktop */}
      {isCartoonMode ? (
        <button
          type="button"
          className="toon-btn toon-sim-toggle"
          aria-label={devPanelOpen ? '收起座舱仿真' : '打开座舱仿真'}
          onClick={toggleDevPanel}
          style={
            isCompactMobile
              ? {
                  position: 'absolute',
                  zIndex: 30,
                  right: isZooMode
                    ? 'max(10px, env(safe-area-inset-right))'
                    : 'max(12px, env(safe-area-inset-right))',
                  ...(isZooMode
                    ? isPortraitMobile
                      ? { bottom: 'calc(76px + env(safe-area-inset-bottom))' }
                      : { bottom: 'max(8px, env(safe-area-inset-bottom))' }
                    : { top: 'max(12px, env(safe-area-inset-top))' }),
                  width: '42px',
                  minWidth: '42px',
                  minHeight: '42px',
                  height: '42px',
                  padding: 0,
                  fontSize: '16px',
                  pointerEvents: 'auto',
                }
              : {
                  position: 'absolute',
                  zIndex: 30,
                  right: '20px',
                  ...(isCarSplitZoo
                    ? { bottom: simulateSystemBars ? '208px' : '148px' }
                    : isZooMode
                      ? { bottom: isShortCarSim ? '14px' : '18px' }
                      : { top: isShortCarSim ? '12px' : '18px' }),
                  minHeight: isShortCarSim ? '50px' : '68px',
                  padding: isShortCarSim ? '0 16px' : '0 22px',
                  fontSize: isShortCarSim ? '15.5px' : '19px',
                  pointerEvents: 'auto',
                }
          }
        >
          {isCompactMobile
            ? devPanelOpen
              ? '✕'
              : '⚙️'
            : devPanelOpen
              ? '✕ 收起仿真'
              : '⚙️ 座舱仿真'}
        </button>
      ) : (
        <button
          type="button"
          className="cockpit-toggle-btn"
          onClick={toggleDevPanel}
        >
          {devPanelOpen ? '收起调试台' : '座舱调试台'}
        </button>
      )}

      {/* Collapsible Cockpit Hardware Workbench */}
      {devPanelOpen && (
        <aside
          className="cockpit-drawer"
          style={
            isCartoonMode
              ? isCompactMobile
                ? isZooMode
                  ? isPortraitMobile
                    ? {
                        top: 'max(12px, env(safe-area-inset-top))',
                        bottom: 'calc(124px + env(safe-area-inset-bottom))',
                        right: 'max(10px, env(safe-area-inset-right))',
                      }
                    : {
                        top: 'max(10px, env(safe-area-inset-top))',
                        bottom: 'calc(56px + env(safe-area-inset-bottom))',
                        right: 'max(10px, env(safe-area-inset-right))',
                      }
                  : {
                      top: 'calc(62px + env(safe-area-inset-top))',
                      bottom: 'max(12px, env(safe-area-inset-bottom))',
                      right: 'max(10px, env(safe-area-inset-right))',
                    }
                : isCarSplitZoo
                  ? {
                      top: '16px',
                      bottom: simulateSystemBars ? '286px' : '226px',
                      right: '20px',
                    }
                  : isZooMode
                    ? {
                        top: '14px',
                        bottom: isShortCarSim ? '74px' : '96px',
                        right: '20px',
                      }
                    : {
                        top: isShortCarSim ? '70px' : '96px',
                        bottom: '18px',
                        right: '20px',
                      }
              : undefined
          }
        >
          <section className="drawer-section">
            <h2 className="drawer-title">1. 理想车机屏幕仿真</h2>
            <div className="preset-grid">
              {SCREEN_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`touch-chip ${preset.id === presetId ? 'active' : ''}`}
                  onClick={() => setPresetId(preset.id as ScreenPresetId)}
                >
                  <span className="chip-main">{preset.shortLabel}</span>
                  <span className="chip-sub">
                    {preset.physicalWidth > 0
                      ? `${preset.physicalWidth}×${preset.physicalHeight} · ${preset.refreshRateHz}Hz`
                      : '铺满当前窗口'}
                  </span>
                </button>
              ))}
            </div>
            <p className="drawer-note">
              {activePreset.models} · {activePreset.chipset} — {activePreset.notes}
            </p>
            <button
              type="button"
              className={`touch-action-btn ${simulateSystemBars ? 'active' : ''}`}
              onClick={() => setSimulateSystemBars(!simulateSystemBars)}
            >
              {simulateSystemBars ? '已开启：模拟状态栏 + 底部 Dock 遮挡' : '模拟车机顶部状态栏与底部 Dock 安全区'}
            </button>
          </section>

          <section className="drawer-section">
            <h2 className="drawer-title">2. 车载麦克风拾音 & 模拟源</h2>
            <div className="meter-row">
              <div className="meter-bar-track">
                <div
                  className={`meter-bar-fill ${audioUi.triggering ? 'hot' : ''}`}
                  style={{ width: `${audioUi.volumePct}%` }}
                />
              </div>
              <span className="meter-value">
                {audioUi.displayDb.toFixed(1)} dB{' '}
                {audioUi.pitchHz ? `· ${audioUi.pitchHz}Hz` : ''}
              </span>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className={`touch-action-btn ${micStatus === 'active' ? 'danger' : 'primary'}`}
                onClick={() => void handleToggleMic()}
              >
                {micStatus === 'active' ? '停止真实麦克风' : '启用真实麦克风'}
              </button>
              <button
                type="button"
                className="touch-action-btn"
                disabled={micStatus !== 'active' || calibratingNoise}
                onClick={() => void handleCalibrateNoise()}
              >
                {calibratingNoise
                  ? '校准底噪中...'
                  : `校准车内底噪 (${Math.round(noiseFloor * 1000) / 10})`}
              </button>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className={`touch-chip compact ${micMode === 'raw-breath' ? 'active' : ''}`}
                onClick={() => void handleSwitchMicMode('raw-breath')}
              >
                吹气/呐喊模式 (关降噪)
              </button>
              <button
                type="button"
                className={`touch-chip compact ${micMode === 'voice-clean' ? 'active' : ''}`}
                onClick={() => void handleSwitchMicMode('voice-clean')}
              >
                人声/音高模式 (开降噪)
              </button>
            </div>

            {micError && <p className="drawer-warning">{micError}</p>}

            <div className="mock-box">
              <div className="mock-header">
                <span>模拟麦克风调试（HTTP/无麦兜底）</span>
                <button
                  type="button"
                  className={`mini-switch ${mockMic.enabled ? 'active' : ''}`}
                  onClick={handleToggleMock}
                >
                  {mockMic.enabled ? '模拟中' : '关闭'}
                </button>
              </div>
              <label className="slider-label">
                <span>模拟音量：{Math.round(mockMic.volume * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={mockMic.volume}
                  onChange={(e) => handleMockVolume(Number(e.target.value))}
                />
              </label>
              <label className="slider-label">
                <span>模拟音高：{Math.round(mockMic.pitchHz)} Hz</span>
                <input
                  type="range"
                  min={100}
                  max={800}
                  step={5}
                  value={mockMic.pitchHz}
                  onChange={(e) => handleMockPitch(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                className="touch-action-btn pulse-btn"
                onPointerDown={handlePulseStart}
                onPointerUp={handlePulseEnd}
                onPointerLeave={handlePulseEnd}
                onPointerCancel={handlePulseEnd}
              >
                按住模拟吹气 / 呐喊脉冲
              </button>
            </div>
          </section>

          <section className="drawer-section">
            <h2 className="drawer-title">3. 跨代车机芯片画质档位 ({effectiveQuality.toUpperCase()})</h2>
            <div className="quality-grid">
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`touch-chip compact ${qualityMode === opt.id ? 'active' : ''}`}
                  onClick={() => setQualityMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
