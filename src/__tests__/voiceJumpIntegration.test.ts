import { describe, expect, it } from 'vitest';
import { COCKPIT_APPS, getCockpitApp } from '../apps/registry';
import { VoiceJumpSessionCoordinator } from '../apps/voice-jump/sessionCoordinator';
import { loadLeaderboard } from '../apps/voice-jump/leaderboardStore';
import type { RemoteMicPacket } from '../systems/audio/RemoteMicBridge';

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

function makeMicPacket(phoneId: string, db: number, seq: number): RemoteMicPacket {
  return {
    t: 'mic',
    phoneId,
    seq,
    sentAt: 1735000000000 + seq * 40,
    db,
    dbfs: -18,
    rms: 0.2,
    norm: 0.5,
    pitchHz: 320,
    low: 0.4,
    mid: 0.5,
    high: 0.3,
    trig: db >= 56,
    wave: [],
  };
}

describe('Voice Jump end-to-end registry & multi-phone session integration', () => {
  it('registers voice-jump in COCKPIT_APPS as the 2nd cockpit game', () => {
    const manifest = getCockpitApp('voice-jump');
    expect(manifest.id).toBe('voice-jump');
    expect(manifest.title).toBe('声浪跳跳乐');
    expect(manifest.kind).toBe('game');
    expect(COCKPIT_APPS.some((a) => a.id === 'voice-jump')).toBe(true);
    expect(COCKPIT_APPS.some((a) => a.id === 'decibel-zoo')).toBe(true);
  });

  it('isolates 2 simultaneous phones with 68 dB anti-crosstalk and auto-saves leaderboard on round end', () => {
    const storage = createMemoryStorage();
    const coord = new VoiceJumpSessionCoordinator({ seed: 101, storage });

    // Two phones join the room -> multi-phone anti-crosstalk (68/62 dB) automatically activates!
    coord.handleRemotePlayer({
      t: 'player',
      phoneId: 'P-AAA',
      sentAt: 1,
      nickname: '老爸',
      animal: 'marmot',
      action: 'join',
    });
    coord.handleRemotePlayer({
      t: 'player',
      phoneId: 'P-BBB',
      sentAt: 2,
      nickname: '宝宝',
      animal: 'rabbit',
      action: 'join',
    });

    expect(coord.isMultiPhoneAntiCrosstalk()).toBe(true);

    const b1 = coord.getSnapshot().blocks[1];
    const exactChargeSec = (b1.x - 0.35) / 4.4;
    const stepsForJump = Math.round(exactChargeSec / 0.02);

    // P-AAA shouts near-mouth at 74 dB while P-BBB picks up 63 dB cabin laugh
    let seq = 1;
    for (let i = 0; i < stepsForJump; i += 1) {
      coord.ingestRemoteMic(makeMicPacket('P-AAA', 74, seq));
      coord.ingestRemoteMic(makeMicPacket('P-BBB', 63, seq));
      coord.step(0.02, 30);
      seq += 1;
    }
    // Both go silent for 0.16s to commit P-AAA's jump, then finish flight
    for (let i = 0; i < 60; i += 1) {
      coord.ingestRemoteMic(makeMicPacket('P-AAA', 30, seq));
      coord.ingestRemoteMic(makeMicPacket('P-BBB', 30, seq));
      coord.step(0.02, 30);
      seq += 1;
    }

    const snapAfterJump = coord.getSnapshot();
    const runnerA = snapAfterJump.runners.find((r) => r.actorId === 'P-AAA')!;
    const runnerB = snapAfterJump.runners.find((r) => r.actorId === 'P-BBB')!;

    expect(runnerA.currentBlockIndex).toBe(1);
    expect(runnerA.distanceM).toBeGreaterThan(3.0);
    // P-BBB was never triggered by 63 dB crosstalk!
    expect(runnerB.currentBlockIndex).toBe(0);
    expect(runnerB.distanceM).toBe(0);

    // Both players overcharge to finish the round -> auto-saved to localStorage immediately!
    coord.engine.triggerOvercharge('P-AAA');
    coord.engine.triggerOvercharge('P-BBB');
    for (let i = 0; i < 80; i += 1) {
      coord.step(0.02, 30);
    }

    expect(coord.getSnapshot().phase).toBe('gameover');
    const savedBoard = loadLeaderboard(storage);
    expect(savedBoard).toHaveLength(2);
    expect(savedBoard[0].nickname).toBe('老爸');
    expect(savedBoard[0].distanceM).toBeCloseTo(runnerA.distanceM, 1);
    expect(savedBoard[1].nickname).toBe('宝宝');
  });
});
