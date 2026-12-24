import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { microphoneEngine } from '../audio/MicrophoneEngine';
import { transientAudio, useCockpitStore } from '../../store/useCockpitStore';

const SAMPLE_WINDOW_SEC = 0.5;
const LOW_FPS_THRESHOLD = 42;
const DOWNGRADE_STRIKES_REQUIRED = 2;

export function AdaptiveQuality(): null {
  const frameCountRef = useRef(0);
  const elapsedRef = useRef(0);
  const lowFpsStrikesRef = useRef(0);

  useFrame((_, delta) => {
    // 1. Sample microphone / mock audio strictly in sync with 60Hz/90Hz render loop (zero GC)
    const sample = microphoneEngine.sample();
    transientAudio.volume = sample.volume;
    transientAudio.normalizedVolume = sample.normalizedVolume;
    transientAudio.peak = sample.peak;
    transientAudio.dbfs = sample.dbfs;
    transientAudio.displayDb = sample.displayDb;
    transientAudio.isTriggering = sample.isTriggering;
    transientAudio.pitchHz = sample.pitchHz;
    transientAudio.lowBand = sample.lowBand;
    transientAudio.midBand = sample.midBand;
    transientAudio.highBand = sample.highBand;
    transientAudio.source = sample.source;
    transientAudio.noiseFloor = sample.noiseFloor;

    // 2. Measure real frame rate every 0.5s and auto-downgrade quality tier on legacy SoCs if needed
    frameCountRef.current += 1;
    elapsedRef.current += Math.min(delta, 0.25);

    if (elapsedRef.current >= SAMPLE_WINDOW_SEC) {
      const measuredFps = Math.round(frameCountRef.current / elapsedRef.current);
      const estimatedHz: 60 | 90 | 120 =
        measuredFps >= 105 ? 120 : measuredFps >= 75 ? 90 : 60;

      const store = useCockpitStore.getState();
      store.setPerfTelemetry(measuredFps, estimatedHz);

      if (store.qualityMode === 'auto') {
        if (measuredFps > 0 && measuredFps < LOW_FPS_THRESHOLD) {
          lowFpsStrikesRef.current += 1;
          if (lowFpsStrikesRef.current >= DOWNGRADE_STRIKES_REQUIRED) {
            lowFpsStrikesRef.current = 0;
            if (store.effectiveQuality === 'high') {
              store.setEffectiveQuality('medium');
            } else if (store.effectiveQuality === 'medium') {
              store.setEffectiveQuality('low');
            }
          }
        } else {
          lowFpsStrikesRef.current = 0;
        }
      } else {
        lowFpsStrikesRef.current = 0;
      }

      frameCountRef.current = 0;
      elapsedRef.current = 0;
    }
  });

  return null;
}
