export type DecibelTier = 'calm' | 'talk' | 'shout' | 'burst';

export interface DecibelTierInfo {
  tier: DecibelTier;
  label: string;
  rangeLabel: string;
  color: string;
}

export const DECIBEL_TIERS: readonly DecibelTierInfo[] = [
  {
    tier: 'calm',
    label: '平静底噪',
    rangeLabel: '30–50 dB',
    color: '#38bdf8',
  },
  {
    tier: 'talk',
    label: '正常说话 / 轻吹',
    rangeLabel: '50–70 dB',
    color: '#34d399',
  },
  {
    tier: 'shout',
    label: '大声呼喊',
    rangeLabel: '70–88 dB',
    color: '#fbbf24',
  },
  {
    tier: 'burst',
    label: '破音怒吼暴走',
    rangeLabel: '88–110 dB',
    color: '#f97316',
  },
] as const;

/**
 * Converts linear RMS amplitude in [0, 1] to digital decibels relative to full scale (dBFS in [-100, 0]).
 */
export function rmsToDbfs(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 1e-5) {
    return -100;
  }
  const db = 20 * Math.log10(rms);
  return Math.max(-100, Math.min(0, db));
}

/**
 * Maps digital RMS amplitude + calibrated cabin noise floor into an intuitive 30-110 dB
 * entertainment scale in logarithmic (dBFS) space.
 */
export function rmsToDisplayDecibels(rms: number, noiseFloor = 0.015): number {
  if (!Number.isFinite(rms) || rms <= 1e-4) {
    return 30;
  }

  const currentDbfs = rmsToDbfs(rms);
  const floorDbfs = Math.max(
    -72,
    Math.min(-24, rmsToDbfs(Math.max(0.0005, noiseFloor))),
  );

  let displayDb: number;
  if (currentDbfs <= floorDbfs) {
    const ratio = (currentDbfs - -85) / Math.max(1, floorDbfs - -85);
    displayDb = 30 + Math.max(0, Math.min(1, ratio)) * 12;
  } else {
    const ratio = Math.max(
      0,
      Math.min(1, (currentDbfs - floorDbfs) / Math.max(1, -2 - floorDbfs)),
    );
    displayDb = 42 + Math.pow(ratio, 1.4) * 68;
  }

  const clamped = Math.max(30, Math.min(110, displayDb));
  return Math.round(clamped * 10) / 10;
}

/**
 * Maps display decibels (30-110 dB) into the 4 expression intensity tiers for the animal stress-relief game.
 */
export function classifyDecibelTier(db: number): DecibelTierInfo {
  if (!Number.isFinite(db) || db < 50) {
    return DECIBEL_TIERS[0];
  }
  if (db < 70) {
    return DECIBEL_TIERS[1];
  }
  if (db < 88) {
    return DECIBEL_TIERS[2];
  }
  return DECIBEL_TIERS[3];
}
