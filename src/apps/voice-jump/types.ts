import type { RemoteAnimalId } from '../../systems/audio/RemoteMicBridge';

export type JumperAnimalId = RemoteAnimalId;

export type BlockArchetype =
  | 'toy-brick'
  | 'cheese-wedge'
  | 'vinyl-speaker'
  | 'jelly-pudding'
  | 'camping-cooler';

export type ComboTier = 0 | 1 | 2 | 3;

export type DeathReason =
  | 'edge-scrape'
  | 'midair-coyote'
  | 'overshoot-split'
  | 'overcharge-glass'
  | 'jelly-slip'
  | 'storm-swept';

export const SOLO_TRIGGER_DB = 56;
export const SOLO_HOLD_DB = 51;
export const MULTI_TRIGGER_DB = 68;
export const MULTI_HOLD_DB = 62;

export const VOICE_DEBOUNCE_SEC = 0.14;
export const MIN_VALID_CHARGE_SEC = 0.08;
export const MAX_OVERCHARGE_SEC = 2.2;

export const JUMP_BASE_DISTANCE_M = 0.35;
export const JUMP_SPEED_M_PER_SEC = 4.4;

export const JELLY_SAFE_HALF_RATIO = 0.35; // Inner 70% caramel cap
export const STANDARD_EDGE_MARGIN_M = 0.1;
export const BULLSEYE_MAX_M = 0.28;
export const BULLSEYE_WIDTH_RATIO = 0.18;

export const STORM_LAG_THRESHOLD_M = 10.0;
export const STORM_COUNTDOWN_SEC = 5.0;
export const REMOTE_RESTART_COOLDOWN_SEC = 2.5;
export const LATE_JOIN_CUTOFF_M = 10.0;
export const MAX_PLAYERS = 4;

export function computeJumpDistanceMeters(chargeSec: number): number {
  const safeT = Number.isFinite(chargeSec) ? Math.max(0, chargeSec) : 0;
  return JUMP_BASE_DISTANCE_M + JUMP_SPEED_M_PER_SEC * safeT;
}

export function computeSuggestedChargeSec(distanceMeters: number): number {
  const safeD = Math.max(JUMP_BASE_DISTANCE_M, distanceMeters);
  return Math.max(
    MIN_VALID_CHARGE_SEC,
    Math.min(MAX_OVERCHARGE_SEC - 0.1, (safeD - JUMP_BASE_DISTANCE_M) / JUMP_SPEED_M_PER_SEC),
  );
}

export const DEATH_EPITAPHS: Record<DeathReason, string> = {
  'edge-scrape': '🦷 差半口气·下巴啃砖大师',
  'midair-coyote': '🪂 嗓子漏风·悬空思考人生',
  'overshoot-split': '🩰 肺活量过剩·劈叉飞出大气层',
  'overcharge-glass': '💥 铁肺憋爆·贴脸擦玻璃冠军',
  'jelly-slip': '🍮 脚底抹油·空中托马斯回旋',
  'storm-swept': '⛈️ 看戏太入迷·被乌云打包带走',
};

export interface PlayerSlotPreset {
  slot: 1 | 2 | 3 | 4;
  defaultAnimal: JumperAnimalId;
  accentColor: string;
  defaultNickname: string;
  laneOffsetY: number;
  laneOffsetZ: number;
}

export const PLAYER_SLOT_PRESETS: readonly PlayerSlotPreset[] = [
  {
    slot: 1,
    defaultAnimal: 'marmot',
    accentColor: '#FF6B35',
    defaultNickname: '1号麦·咆哮鼠',
    laneOffsetY: 0,
    laneOffsetZ: 0.28,
  },
  {
    slot: 2,
    defaultAnimal: 'rabbit',
    accentColor: '#FF6B9D',
    defaultNickname: '2号麦·窜天兔',
    laneOffsetY: 0.14,
    laneOffsetZ: -0.06,
  },
  {
    slot: 3,
    defaultAnimal: 'giraffe',
    accentColor: '#F7C331',
    defaultNickname: '3号麦·高音鹿',
    laneOffsetY: 0.28,
    laneOffsetZ: -0.4,
  },
  {
    slot: 4,
    defaultAnimal: 'elephant',
    accentColor: '#1689FC',
    defaultNickname: '4号麦·重低象',
    laneOffsetY: 0.42,
    laneOffsetZ: -0.74,
  },
] as const;

export const CAR_SEAT_TAGS = ['主驾', '副驾', '后排左', '后排右'] as const;

export const PHONE_NICKNAME_CHIPS = [
  '主驾',
  '副驾',
  '后排左',
  '后排右',
  '咆哮王',
  '高音帝',
  '铁肺王',
  '宝宝',
] as const;

export const ANIMAL_EMOJI_MAP: Record<JumperAnimalId, string> = {
  marmot: '🦫',
  giraffe: '🦒',
  rabbit: '🐰',
  elephant: '🐘',
  monkey: '🐵',
};

export const COMBO_TIER_LABELS: Record<ComboTier, string> = {
  0: '',
  1: '🔥 屁股着火',
  2: '🛞 脚踩风火飞轮',
  3: '🚀 彩虹音浪火箭',
};
