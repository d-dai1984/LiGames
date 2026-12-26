import { describe, expect, it } from 'vitest';
import { getCoverQrEntryLabel } from '../apps/voice-jump/VoiceJumpCoverScreen';
import { VoiceJumpSessionCoordinator } from '../apps/voice-jump/sessionCoordinator';
import {
  JUMP_BASE_DISTANCE_M,
  JUMP_SPEED_M_PER_SEC,
} from '../apps/voice-jump/types';
import type { RemoteMicPacket } from '../systems/audio/RemoteMicBridge';

function chargeForExactDistance(distance: number): number {
  return (distance - JUMP_BASE_DISTANCE_M) / JUMP_SPEED_M_PER_SEC;
}

function makeLoudMicPacket(phoneId: string, db: number, seq: number): RemoteMicPacket {
  return {
    t: 'mic',
    phoneId,
    seq,
    sentAt: 1735000000000 + seq * 40,
    db,
    dbfs: -12,
    rms: 0.35,
    norm: 0.72,
    pitchHz: 340,
    low: 0.4,
    mid: 0.5,
    high: 0.3,
    trig: db >= 56,
    wave: [],
  };
}

describe('Voice Jump pre-start Cover Screen gate', () => {
  it('starts active by default for backwards compatibility', () => {
    const coord = new VoiceJumpSessionCoordinator({ seed: 101 });
    expect(coord.isStarted()).toBe(true);
  });

  it('pauses gameplay and blocks local/remote charging until startGame() is clicked, while allowing phones to pair in cover lobby', () => {
    const coord = new VoiceJumpSessionCoordinator({
      seed: 101,
      startPaused: true,
    });
    expect(coord.isStarted()).toBe(false);

    // Local shouting & manual hold while on cover screen must NOT charge or jump
    coord.setLocalManualHold(true);
    for (let i = 0; i < 40; i += 1) {
      const events = coord.step(0.02, 85);
      expect(events).toEqual([]);
    }
    coord.setLocalManualHold(false);
    for (let i = 0; i < 20; i += 1) {
      expect(coord.step(0.02, 30)).toEqual([]);
    }

    let snap = coord.getSnapshot();
    expect(snap.runners[0].currentBlockIndex).toBe(0);
    expect(snap.runners[0].state).toBe('idle');
    expect(snap.runners[0].chargeSec).toBe(0);

    // Remote phone joins & sends loud mic packets while on Cover Screen:
    // phone MUST be registered in lobby, but MUST NOT charge or jump yet!
    coord.handleRemotePlayer({
      t: 'player',
      phoneId: 'P-COVER',
      sentAt: 1,
      nickname: '副驾',
      animal: 'rabbit',
      action: 'join',
    });
    for (let i = 1; i <= 30; i += 1) {
      coord.ingestRemoteMic(makeLoudMicPacket('P-COVER', 84, i));
      coord.step(0.02, 30);
    }
    for (let i = 31; i <= 45; i += 1) {
      coord.ingestRemoteMic(makeLoudMicPacket('P-COVER', 30, i));
      coord.step(0.02, 30);
    }

    expect(coord.getConnectedPhoneCount()).toBe(1);
    snap = coord.getSnapshot();
    expect(snap.runners[0].actorId).toBe('P-COVER');
    expect(snap.runners[0].currentBlockIndex).toBe(0);
    expect(snap.runners[0].state).toBe('idle');
    expect(snap.runners[0].chargeSec).toBe(0);

    // Remote restart packet while still on Cover Screen is ignored
    const restartedOnCover = coord.handleRemotePlayer({
      t: 'player',
      phoneId: 'P-COVER',
      sentAt: 2,
      action: 'restart',
    });
    expect(restartedOnCover).toBe(false);
    expect(coord.isStarted()).toBe(false);
  });

  it('activates gameplay on startGame() with clean charge state and resets cleanly on returnToCover()', () => {
    const coord = new VoiceJumpSessionCoordinator({
      seed: 101,
      startPaused: true,
    });

    coord.startGame();
    expect(coord.isStarted()).toBe(true);

    // Now shouting charges and lands on Block #1 normally
    const b1 = coord.getSnapshot().blocks[1];
    const chargeSec = chargeForExactDistance(b1.x);
    const steps = Math.round(chargeSec / 0.02);

    for (let i = 0; i < steps; i += 1) {
      coord.step(0.02, 78);
    }
    for (let i = 0; i < 60; i += 1) {
      coord.step(0.02, 30);
    }

    expect(coord.getSnapshot().runners[0].currentBlockIndex).toBe(1);
    expect(coord.getSnapshot().runners[0].distanceM).toBeGreaterThan(3.0);

    // Returning to cover resets the round and re-engages the pre-start gate
    coord.returnToCover();
    expect(coord.isStarted()).toBe(false);
    expect(coord.getSnapshot().runners[0].currentBlockIndex).toBe(0);
    expect(coord.getSnapshot().runners[0].distanceM).toBe(0);
  });

  it('formats the Cover Page QR mic entry label and connected phone badge cleanly', () => {
    expect(getCoverQrEntryLabel(0)).toEqual({
      mainLabel: '扫码开麦',
      badgeText: null,
    });
    expect(getCoverQrEntryLabel(2)).toEqual({
      mainLabel: '扫码开麦',
      badgeText: '已连 2 台',
    });
  });
});
