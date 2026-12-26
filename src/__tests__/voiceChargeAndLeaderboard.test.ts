import { describe, expect, it } from 'vitest';
import {
  CAR_SEAT_TAGS,
  computeJumpDistanceMeters,
  DEATH_EPITAPHS,
  MAX_OVERCHARGE_SEC,
  MULTI_HOLD_DB,
  MULTI_TRIGGER_DB,
  PLAYER_SLOT_PRESETS,
  SOLO_HOLD_DB,
  SOLO_TRIGGER_DB,
} from '../apps/voice-jump/types';
import {
  MultiPlayerVoiceRouter,
  type VoiceChargeEvent,
} from '../apps/voice-jump/voiceChargeRouter';
import {
  clearLeaderboard,
  loadLeaderboard,
  recordRoundEntries,
  updateLeaderboardEntryName,
  VOICE_JUMP_LEADERBOARD_KEY,
} from '../apps/voice-jump/leaderboardStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Voice Jump types, MultiPlayerVoiceRouter & leaderboardStore', () => {
  it('computes calibrated linear jump distance D = 0.35 + 4.40 * T and exposes required presets', () => {
    expect(computeJumpDistanceMeters(0)).toBeCloseTo(0.35, 3);
    expect(computeJumpDistanceMeters(0.1)).toBeCloseTo(0.79, 3);
    expect(computeJumpDistanceMeters(0.5)).toBeCloseTo(2.55, 3);
    expect(computeJumpDistanceMeters(1.0)).toBeCloseTo(4.75, 3);
    expect(computeJumpDistanceMeters(1.8)).toBeCloseTo(8.27, 3);

    expect(SOLO_TRIGGER_DB).toBe(56);
    expect(SOLO_HOLD_DB).toBe(51);
    expect(MULTI_TRIGGER_DB).toBe(68);
    expect(MULTI_HOLD_DB).toBe(62);
    expect(MAX_OVERCHARGE_SEC).toBe(2.2);

    expect(PLAYER_SLOT_PRESETS).toHaveLength(4);
    expect(CAR_SEAT_TAGS).toEqual(['主驾', '副驾', '后排左', '后排右']);
    expect(DEATH_EPITAPHS['edge-scrape']).toBe('🦷 差半口气·下巴啃砖大师');
    expect(DEATH_EPITAPHS['midair-coyote']).toBe('🪂 嗓子漏风·悬空思考人生');
    expect(DEATH_EPITAPHS['overshoot-split']).toBe('🩰 肺活量过剩·劈叉飞出大气层');
    expect(DEATH_EPITAPHS['overcharge-glass']).toBe('💥 铁肺憋爆·贴脸擦玻璃冠军');
    expect(DEATH_EPITAPHS['jelly-slip']).toBe('🍮 脚底抹油·空中托马斯回旋');
    expect(DEATH_EPITAPHS['storm-swept']).toBe('⛈️ 看戏太入迷·被乌云打包带走');
  });

  it('bridges 90ms breath dip inside 140ms debounce window and excludes trailing 140ms silence', () => {
    const router = new MultiPlayerVoiceRouter();
    router.setMultiPhoneMode(false);
    const events: VoiceChargeEvent[] = [];

    // 0.40s voicing at 60 dB
    for (let i = 0; i < 20; i += 1) {
      router.feedDb('P-1', 60);
      events.push(...router.step(0.02));
    }
    expect(events).toHaveLength(0);
    expect(router.getChannelState('P-1').isCharging).toBe(true);

    // 0.08s dip below 51 dB (40 dB) -> bridged!
    for (let i = 0; i < 4; i += 1) {
      router.feedDb('P-1', 40);
      events.push(...router.step(0.02));
    }
    expect(events).toHaveLength(0);

    // 0.32s voicing sustained at 53 dB (>= 51 dB hold gate)
    for (let i = 0; i < 16; i += 1) {
      router.feedDb('P-1', 53);
      events.push(...router.step(0.02));
    }
    expect(events).toHaveLength(0);

    // 0.16s silence -> commits jump at 140ms, excluding trailing silence
    for (let i = 0; i < 8; i += 1) {
      router.feedDb('P-1', 30);
      events.push(...router.step(0.02));
    }

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('release');
    expect(events[0].actorId).toBe('P-1');
    // 0.40 + 0.08 (bridged) + 0.32 = 0.80s (trailing 0.14s excluded)
    expect(events[0].chargeSec).toBeCloseTo(0.8, 2);
  });

  it('rejects < 80ms coughs, enforces 68/62 dB multi-phone anti-crosstalk, and triggers 2.20s overcharge lockout', () => {
    const router = new MultiPlayerVoiceRouter();
    router.setMultiPhoneMode(true);
    const events: VoiceChargeEvent[] = [];

    // Neighbor laugh at 64 dB in multi-phone mode -> never starts charging
    for (let i = 0; i < 25; i += 1) {
      router.feedDb('P-2', 64);
      events.push(...router.step(0.02));
    }
    expect(router.getChannelState('P-2').isCharging).toBe(false);
    expect(events).toHaveLength(0);

    // Short 60ms burst at 72 dB followed by 160ms silence -> ignored as noise
    for (let i = 0; i < 3; i += 1) {
      router.feedDb('P-2', 72);
      events.push(...router.step(0.02));
    }
    for (let i = 0; i < 8; i += 1) {
      router.feedDb('P-2', 30);
      events.push(...router.step(0.02));
    }
    expect(events).toHaveLength(0);

    // Continuous 2.50s shout at 74 dB -> fires overcharge ONCE at 2.20s and locks out until silence
    for (let i = 0; i < 125; i += 1) {
      router.feedDb('P-2', 74);
      events.push(...router.step(0.02));
    }
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('overcharge');
    expect(events[0].chargeSec).toBeCloseTo(2.2, 2);
    expect(router.getChannelState('P-2').isCharging).toBe(false);
  });

  it('supports snappy 0ms release on manual hold button without debounce lag', () => {
    const router = new MultiPlayerVoiceRouter();
    const events: VoiceChargeEvent[] = [];

    router.setManualHold('LOCAL', true);
    for (let i = 0; i < 25; i += 1) {
      events.push(...router.step(0.02)); // 0.50s
    }
    expect(events).toHaveLength(0);

    router.setManualHold('LOCAL', false);
    events.push(...router.step(0.016));

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('release');
    expect(events[0].actorId).toBe('LOCAL');
    expect(events[0].chargeSec).toBeCloseTo(0.5, 2);
  });

  it('persists Top-20 leaderboard sorted by distanceM -> blocksCleared -> maxStreak and supports in-place rename', () => {
    const storage = createMemoryStorage();

    // Insert 22 entries to verify Top-20 cap & sorting
    const batch = Array.from({ length: 22 }, (_, i) => ({
      nickname: `玩家${i + 1}`,
      animal: 'marmot' as const,
      distanceM: i === 5 ? 42.5 : i * 3.1,
      blocksCleared: i === 5 ? 12 : i,
      maxStreak: i,
      epitaph: DEATH_EPITAPHS['edge-scrape'],
      sourceLabel: '手机麦',
    }));

    const saved = recordRoundEntries(batch, storage);
    expect(storage.getItem(VOICE_JUMP_LEADERBOARD_KEY)).toBeTruthy();

    const loaded = loadLeaderboard(storage);
    expect(loaded).toHaveLength(20);
    // Highest distance should be player 22: 21 * 3.1 = 65.1m
    expect(loaded[0].distanceM).toBeCloseTo(65.1, 1);
    expect(loaded[0].nickname).toBe('玩家22');

    // Rename saved entry in-place
    const target = saved.find((e) => e.nickname === '玩家22')!;
    const renamed = updateLeaderboardEntryName(target.id, '副驾', storage);
    expect(renamed[0].nickname).toBe('副驾');
    expect(loadLeaderboard(storage)[0].nickname).toBe('副驾');

    clearLeaderboard(storage);
    expect(loadLeaderboard(storage)).toHaveLength(0);
  });
});
