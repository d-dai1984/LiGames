import { create } from 'zustand';
import {
  getScreenPreset,
  type QualityMode,
  type QualityTier,
  type ScreenPresetId,
} from '../config/screenPresets';
import type { CockpitAppId } from '../foundation/types';
import {
  createEmptyAudioTelemetry,
  type AudioTelemetryFrame,
  type MicCaptureMode,
  type MicStatus,
  type MockMicState,
} from '../systems/audio/MicrophoneEngine';
import type { ActiveTouchPoint, TouchZoneCounts } from '../systems/touch/MultiTouchManager';

/**
 * High-frequency mutable transient refs read directly inside 60Hz/90Hz render loops
 * without triggering React re-renders.
 */
export const transientAudio: AudioTelemetryFrame = createEmptyAudioTelemetry();
export const transientTouches: { current: ActiveTouchPoint[] } = { current: [] };

export type ActiveCockpitAppId =
  | 'game-hub'
  | 'decibel-zoo'
  | 'voice-jump'
  | CockpitAppId;

export interface CockpitState {
  activeAppId: ActiveCockpitAppId;
  presetId: ScreenPresetId;
  simulateSystemBars: boolean;
  qualityMode: QualityMode;
  effectiveQuality: QualityTier;
  fps: number;
  estimatedHz: 60 | 90 | 120;
  viewportWidth: number;
  viewportHeight: number;
  micMode: MicCaptureMode;
  micStatus: MicStatus;
  micError: string | null;
  noiseFloor: number;
  calibratingNoise: boolean;
  mockMic: MockMicState;
  touchCounts: TouchZoneCounts;
  devPanelOpen: boolean;

  setActiveAppId: (appId: ActiveCockpitAppId) => void;
  setPresetId: (presetId: ScreenPresetId) => void;
  setSimulateSystemBars: (enabled: boolean) => void;
  setQualityMode: (mode: QualityMode) => void;
  setEffectiveQuality: (tier: QualityTier) => void;
  setPerfTelemetry: (fps: number, estimatedHz: 60 | 90 | 120) => void;
  setViewportSize: (width: number, height: number) => void;
  setMicMode: (mode: MicCaptureMode) => void;
  setMicStatus: (status: MicStatus, error?: string | null) => void;
  setNoiseFloor: (floor: number) => void;
  setCalibratingNoise: (calibrating: boolean) => void;
  setMockMic: (partial: Partial<MockMicState>) => void;
  setTouchCounts: (counts: TouchZoneCounts) => void;
  setDevPanelOpen: (open: boolean) => void;
  toggleDevPanel: () => void;
}

export const useCockpitStore = create<CockpitState>((set) => ({
  activeAppId: 'game-hub',
  presetId: 'native-responsive',
  simulateSystemBars: false,
  qualityMode: 'auto',
  effectiveQuality: 'high',
  fps: 60,
  estimatedHz: 60,
  viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
  viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 810,
  micMode: 'raw-breath',
  micStatus: 'idle',
  micError: null,
  noiseFloor: 0.015,
  calibratingNoise: false,
  mockMic: {
    enabled: false,
    volume: 0,
    pitchHz: 260,
  },
  touchCounts: {
    total: 0,
    driverLeft: 0,
    passengerRight: 0,
    center: 0,
  },
  devPanelOpen: false,

  setActiveAppId: (activeAppId) => set({ activeAppId }),

  setPresetId: (presetId) =>
    set((state) => {
      const preset = getScreenPreset(presetId);
      const nextEffective =
        state.qualityMode === 'auto' ? preset.defaultTier : state.qualityMode;
      return {
        presetId,
        effectiveQuality: nextEffective,
      };
    }),

  setSimulateSystemBars: (simulateSystemBars) => set({ simulateSystemBars }),

  setQualityMode: (qualityMode) =>
    set((state) => {
      if (qualityMode === 'auto') {
        const preset = getScreenPreset(state.presetId);
        return { qualityMode, effectiveQuality: preset.defaultTier };
      }
      return { qualityMode, effectiveQuality: qualityMode };
    }),

  setEffectiveQuality: (effectiveQuality) => set({ effectiveQuality }),

  setPerfTelemetry: (fps, estimatedHz) => set({ fps, estimatedHz }),

  setViewportSize: (viewportWidth, viewportHeight) =>
    set({ viewportWidth, viewportHeight }),

  setMicMode: (micMode) => set({ micMode }),

  setMicStatus: (micStatus, micError = null) => set({ micStatus, micError }),

  setNoiseFloor: (noiseFloor) => set({ noiseFloor }),

  setCalibratingNoise: (calibratingNoise) => set({ calibratingNoise }),

  setMockMic: (partial) =>
    set((state) => ({
      mockMic: { ...state.mockMic, ...partial },
    })),

  setTouchCounts: (touchCounts) => set({ touchCounts }),

  setDevPanelOpen: (devPanelOpen) => set({ devPanelOpen }),

  toggleDevPanel: () => set((state) => ({ devPanelOpen: !state.devPanelOpen })),
}));
