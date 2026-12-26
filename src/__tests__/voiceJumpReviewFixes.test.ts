import { describe, expect, it } from 'vitest';
import { getCockpitOverlayPlacement } from '../components/CockpitDevOverlay';
import { ParkourRaceEngine } from '../apps/voice-jump/parkourEngine';
import { VoiceJumpSessionCoordinator } from '../apps/voice-jump/sessionCoordinator';
import {
  JUMP_BASE_DISTANCE_M,
  JUMP_SPEED_M_PER_SEC,
} from '../apps/voice-jump/types';
import type { RemoteMicPacket } from '../systems/audio/RemoteMicBridge';

function chargeForExactDistance(distance: number): number {
  return (distance - JUMP_BASE_DISTANCE_M) / JUMP_SPEED_M_PER_SEC;
}

function advance(engine: ParkourRaceEngine, totalSec: number, dt = 0.02): void {
  const steps = Math.ceil(totalSec / dt);
  for (let i = 0; i < steps; i += 1) {
    engine.step(dt);
  }
}

function makeMicPacket(phoneId: string, db: number, seq: number): RemoteMicPacket {
  return {
    t: 'mic',
    phoneId,
    seq,
    sentAt: 1735000000000 + seq * 40,
    db,
    dbfs: -15,
    rms: 0.3,
    norm: 0.6,
    pitchHz: 320,
    low: 0.4,
    mid: 0.5,
    high: 0.3,
    trig: db >= 56,
    wave: [],
  };
}

describe('Voice Jump final review fixes (Critical & Important regressions)', () => {
  it('treats voice-jump as cartoon game in CockpitDevOverlay (hides top dark bar & puts toggle bottom-right)', () => {
    const placement = getCockpitOverlayPlacement('voice-jump');
    expect(placement.isCartoonMode).toBe(true);
    expect(placement.isCartoonGame).toBe(true);
    expect(placement.hideTelemetryBar).toBe(true);
    expect(placement.togglePosition).toBe('bottom-right');

    const toolPlacement = getCockpitOverlayPlacement('mic-verifier');
    expect(toolPlacement.hideTelemetryBar).toBe(false);
    expect(toolPlacement.togglePosition).toBe('top-right');
  });

  it('prunes disconnected phones mid-round to prevent deadlock, drops 68dB anti-crosstalk, and excludes them on reset', () => {
    const coord = new VoiceJumpSessionCoordinator({ seed: 101 });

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

    // P-AAA jumps and dies immediately; P-BBB disconnects (no longer in live phone set)
    coord.engine.triggerOvercharge('P-AAA');
    for (let i = 0; i < 70; i += 1) coord.step(0.02, 30);

    coord.syncLivePhones(['P-AAA']);
    coord.step(0.02, 30);

    const snap = coord.getSnapshot();
    expect(snap.phase).toBe('gameover');
    expect(coord.isMultiPhoneAntiCrosstalk()).toBe(false);

    // Next round only spawns live P-AAA, never disconnected P-BBB!
    coord.resetRound();
    const nextRunners = coord.getSnapshot().runners;
    expect(nextRunners.map((r) => r.actorId)).toEqual(['P-AAA']);
  });

  it('keeps leaderDistanceM strictly equal to confirmed landed block meters even after mid-air overshoot death', () => {
    const engine = new ParkourRaceEngine(11);
    const b1 = engine.getSnapshot().blocks[1];
    // Overshoot well past Block #1 into the abyss (e.g., 7.0m)
    engine.triggerJump('LOCAL', chargeForExactDistance(b1.x + b1.width * 0.5 + 1.5));
    advance(engine, 1.8);

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('gameover');
    expect(snap.runners[0].distanceM).toBe(0);
    expect(snap.leaderDistanceM).toBe(0);
  });

  it('blocks voice charging while runner is airborne/settling and rejects triggerOvercharge mid-flight', () => {
    const coord = new VoiceJumpSessionCoordinator({ seed: 101 });
    const b1 = coord.getSnapshot().blocks[1];
    const exactCharge = chargeForExactDistance(b1.x);

    // Launch LOCAL onto Block #1
    coord.engine.triggerJump('LOCAL', exactCharge);
    expect(coord.engine.triggerOvercharge('LOCAL')).toBe(false);

    // Cheer loudly at 85 dB throughout the entire flight + settle!
    for (let i = 0; i < 45; i += 1) {
      coord.step(0.02, 85);
    }
    // Now drop to silence -> must NOT trigger an unintended second jump or overcharge!
    for (let i = 0; i < 20; i += 1) {
      coord.step(0.02, 30);
    }

    const r = coord.getSnapshot().runners[0];
    expect(r.alive).toBe(true);
    expect(r.currentBlockIndex).toBe(1);
    expect(r.state).toBe('idle');

    // Same for remote phone cheering mid-flight
    const coord2 = new VoiceJumpSessionCoordinator({ seed: 101 });
    coord2.ingestRemoteMic(makeMicPacket('P-1', 30, 1));
    coord2.engine.triggerJump('P-1', exactCharge);
    for (let i = 2; i < 47; i += 1) {
      coord2.ingestRemoteMic(makeMicPacket('P-1', 88, i));
      coord2.step(0.02, 30);
    }
    for (let i = 47; i < 65; i += 1) {
      coord2.ingestRemoteMic(makeMicPacket('P-1', 30, i));
      coord2.step(0.02, 30);
    }
    const r2 = coord2.getSnapshot().runners[0];
    expect(r2.alive).toBe(true);
    expect(r2.currentBlockIndex).toBe(1);
    expect(r2.state).toBe('idle');
  });

  it('preserves maxStreak on CarPlayerStanding after Fire-Butt Shield Rescue resets current streak to 0', () => {
    const engine = new ParkourRaceEngine(7);

    // 3 Bullseyes -> streak 6, maxStreak 6, hasShield = true
    for (let i = 0; i < 3; i += 1) {
      const snap = engine.getSnapshot();
      const cur = snap.blocks[snap.runners[0].currentBlockIndex];
      const next = snap.blocks[snap.runners[0].currentBlockIndex + 1];
      engine.triggerJump('LOCAL', chargeForExactDistance(next.x - cur.x));
      advance(engine, 1.0);
    }

    // Trigger Fire-Butt Rescue (resets streak -> 0, preserves maxStreak === 6)
    const snapBeforeMiss = engine.getSnapshot();
    const cur = snapBeforeMiss.blocks[snapBeforeMiss.runners[0].currentBlockIndex];
    const next = snapBeforeMiss.blocks[snapBeforeMiss.runners[0].currentBlockIndex + 1];
    engine.triggerJump(
      'LOCAL',
      chargeForExactDistance(next.x - cur.x - next.width * 0.5 - 0.12),
    );
    advance(engine, 1.5);

    const standings = engine.getRankedStandings();
    expect(standings[0].streak).toBe(0);
    expect(standings[0].maxStreak).toBe(6);
  });
});
