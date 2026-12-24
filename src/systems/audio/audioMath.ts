export interface BandEnergies {
  low: number;
  mid: number;
  high: number;
}

/**
 * Computes root-mean-square (RMS) amplitude in [0, 1] from PCM time-domain samples in [-1, 1].
 */
export function computeRmsVolume(timeDomainData: Float32Array): number {
  const len = timeDomainData.length;
  if (len === 0) {
    return 0;
  }
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const sample = timeDomainData[i];
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / len);
}

/**
 * Subtracts calibrated cabin noise floor and scales remaining signal to [0, 1].
 */
export function normalizeAboveNoiseFloor(
  rms: number,
  noiseFloor: number,
  sensitivity = 0.22,
): number {
  if (!Number.isFinite(rms) || rms <= noiseFloor) {
    return 0;
  }
  const denom = Math.max(0.01, sensitivity);
  const normalized = (rms - noiseFloor) / denom;
  return Math.max(0, Math.min(1, normalized));
}

/**
 * Extracts fundamental vocal/tonal pitch in Hz (80Hz - 1000Hz) using normalized autocorrelation.
 * Picks the first strong local peak to avoid octave-down subharmonic lock, refined with parabolic interpolation.
 */
export function detectAutocorrelationPitch(
  timeDomainData: Float32Array,
  sampleRate: number,
  minRms = 0.015,
): number | null {
  const size = timeDomainData.length;
  if (size < 64 || sampleRate <= 0) {
    return null;
  }

  const rms = computeRmsVolume(timeDomainData);
  if (rms < minRms) {
    return null;
  }

  const minLag = Math.max(2, Math.floor(sampleRate / 1000));
  const maxLag = Math.min(Math.floor(sampleRate / 80), Math.floor(size / 2) - 1);
  if (maxLag <= minLag) {
    return null;
  }

  const correlations = new Float32Array(maxLag + 1);
  let maxCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let dot = 0;
    let energyA = 0;
    let energyB = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i += 1) {
      const a = timeDomainData[i];
      const b = timeDomainData[i + lag];
      dot += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    const corr = denom > 1e-9 ? dot / denom : 0;
    correlations[lag] = corr;
    if (corr > maxCorr) {
      maxCorr = corr;
    }
  }

  if (maxCorr < 0.55) {
    return null;
  }

  const threshold = Math.max(0.55, maxCorr * 0.88);
  let bestLag = -1;

  for (let lag = minLag + 1; lag < maxLag; lag += 1) {
    const prev = correlations[lag - 1];
    const curr = correlations[lag];
    const next = correlations[lag + 1];
    if (curr >= threshold && curr >= prev && curr >= next) {
      bestLag = lag;
      break;
    }
  }

  if (bestLag === -1) {
    let fallbackLag = minLag;
    let fallbackVal = correlations[minLag];
    for (let lag = minLag + 1; lag <= maxLag; lag += 1) {
      if (correlations[lag] > fallbackVal) {
        fallbackVal = correlations[lag];
        fallbackLag = lag;
      }
    }
    bestLag = fallbackLag;
  }

  // Parabolic interpolation around bestLag for sub-sample frequency precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y1 = correlations[bestLag - 1];
    const y2 = correlations[bestLag];
    const y3 = correlations[bestLag + 1];
    const denom = 2 * (2 * y2 - y1 - y3);
    if (Math.abs(denom) > 1e-6) {
      const shift = (y3 - y1) / denom;
      if (Math.abs(shift) <= 1) {
        refinedLag = bestLag + shift;
      }
    }
  }

  const freq = sampleRate / refinedLag;
  if (freq < 75 || freq > 1050) {
    return null;
  }
  return freq;
}

/**
 * Splits FFT byte spectrum (0-255) into low / mid / high normalized band energies in [0, 1].
 */
export function computeBandEnergies(freqByteData: Uint8Array): BandEnergies {
  const len = freqByteData.length;
  if (len === 0) {
    return { low: 0, mid: 0, high: 0 };
  }

  const lowEnd = Math.max(1, Math.floor(len * 0.12));
  const midEnd = Math.max(lowEnd + 1, Math.floor(len * 0.45));

  const averageRange = (start: number, end: number): number => {
    if (end <= start) return 0;
    let sum = 0;
    for (let i = start; i < end; i += 1) {
      sum += freqByteData[i];
    }
    return sum / ((end - start) * 255);
  };

  return {
    low: averageRange(0, lowEnd),
    mid: averageRange(lowEnd, midEnd),
    high: averageRange(midEnd, len),
  };
}
