import { describe, expect, it } from 'vitest';
import {
  computeParkourCameraTarget,
  ParkourRaceEngine,
  sampleTutorialArcPoints,
} from '../apps/voice-jump/parkourEngine';
import {
  DEATH_EPITAPHS,
  JUMP_BASE_DISTANCE_M,
  JUMP_SPEED_M_PER_SEC,
} from '../apps/voice-jump/types';

function chargeForExactDistance(distance: number): number {
  return (distance - JUMP_BASE_DISTANCE_M) / JUMP_SPEED_M_PER_SEC;
}

function advance(engine: ParkourRaceEngine, totalSec: number, stepDt = 0.02): void {
  const steps = Math.ceil(totalSec / stepDt);
  for (let i = 0; i < steps; i += 1) {
    engine.step(stepDt);
  }
}

describe('ParkourRaceEngine core physics, Combo rescue, deaths & multi-player lifecycle', () => {
  it('generates valid seeded blocks with tutorial guide on jumps 1-2 and jelly-pudding from index >= 11', () => {
    const engine = new ParkourRaceEngine(42);
    const snap = engine.getSnapshot();

    expect(snap.blocks[0].x).toBe(0);
    expect(snap.blocks[0].width).toBe(2.6);
    expect(snap.runners[0].showTutorialGuide).toBe(true);

    // Verify early gaps and widths obey spec curves
    for (let i = 1; i < snap.blocks.length; i += 1) {
      const gap = snap.blocks[i].x - snap.blocks[i - 1].x;
      expect(gap).toBeGreaterThanOrEqual(3.35);
      expect(gap).toBeLessThanOrEqual(8.45);
      expect(snap.blocks[i].width).toBeGreaterThanOrEqual(1.28);
      expect(snap.blocks[i].width).toBeLessThanOrEqual(2.6);
      if (i < 11) {
        expect(snap.blocks[i].archetype).not.toBe('jelly-pudding');
      }
    }

    // Ensure extending beyond block 25 produces at least one jelly-pudding
    engine.ensureBlocksUpTo(30);
    const extended = engine.getSnapshot().blocks;
    expect(extended.slice(11).some((b) => b.archetype === 'jelly-pudding')).toBe(true);

    // Tutorial arc points sample clean parabola
    const pts = sampleTutorialArcPoints(0, 4.0, 8);
    expect(pts).toHaveLength(9);
    expect(pts[0].x).toBeCloseTo(0, 3);
    expect(pts[8].x).toBeCloseTo(4.0, 3);
    expect(pts[4].y).toBeGreaterThan(pts[0].y);
  });

  it('treats tiny hum back onto current block as harmless stumble, then settles safe/bullseye landings onto exact center X_k', () => {
    const engine = new ParkourRaceEngine(101);

    // Tiny 0.09s hum -> D = 0.746m < 1.22m half-width of Block #0 -> harmless stumble!
    engine.triggerJump('LOCAL', 0.09);
    advance(engine, 0.9);
    let runner = engine.getSnapshot().runners[0];
    expect(runner.alive).toBe(true);
    expect(runner.currentBlockIndex).toBe(0);
    expect(runner.streak).toBe(0);
    expect(runner.worldX).toBeCloseTo(0, 2);

    // Bullseye onto Block #1 -> streak += 2, settles to exact Block #1 center
    const b1 = engine.getSnapshot().blocks[1];
    engine.triggerJump('LOCAL', chargeForExactDistance(b1.x));
    advance(engine, 1.0);
    runner = engine.getSnapshot().runners[0];
    expect(runner.alive).toBe(true);
    expect(runner.currentBlockIndex).toBe(1);
    expect(runner.streak).toBe(2);
    expect(runner.isLastLandingBullseye).toBe(true);
    expect(runner.worldX).toBeCloseTo(b1.x, 2);
    expect(runner.distanceM).toBeCloseTo(Math.round(b1.x * 10) / 10, 1);

    // Safe off-center landing onto Block #2 -> streak += 1 (total 3 -> Tier 1 Fire-Butt!) and still settles to exact b2.x
    const b2 = engine.getSnapshot().blocks[2];
    const safeOffset = b2.width * 0.32;
    engine.triggerJump('LOCAL', chargeForExactDistance(b2.x - b1.x + safeOffset));
    advance(engine, 1.0);
    runner = engine.getSnapshot().runners[0];
    expect(runner.alive).toBe(true);
    expect(runner.currentBlockIndex).toBe(2);
    expect(runner.streak).toBe(3);
    expect(runner.comboTier).toBe(1);
    expect(runner.worldX).toBeCloseTo(b2.x, 2);
    expect(runner.showTutorialGuide).toBe(false);
  });

  it('evolves Combo 3/6/10, grants Wind-Fire Wheel shield at streak 6, and triggers Fire-Butt Rescue on miss', () => {
    const engine = new ParkourRaceEngine(7);

    // 3 Bullseyes -> streak 2, 4, 6 -> Tier 2 Wind-Fire Wheels + hasShield = true!
    for (let step = 0; step < 3; step += 1) {
      const snap = engine.getSnapshot();
      const cur = snap.blocks[snap.runners[0].currentBlockIndex];
      const next = snap.blocks[snap.runners[0].currentBlockIndex + 1];
      engine.triggerJump('LOCAL', chargeForExactDistance(next.x - cur.x));
      advance(engine, 1.0);
    }

    let runner = engine.getSnapshot().runners[0];
    expect(runner.streak).toBe(6);
    expect(runner.comboTier).toBe(2);
    expect(runner.hasShield).toBe(true);

    // 2 more Bullseyes -> streak 10 -> Tier 3 Rainbow Rocket!
    for (let step = 0; step < 2; step += 1) {
      const snap = engine.getSnapshot();
      const cur = snap.blocks[snap.runners[0].currentBlockIndex];
      const next = snap.blocks[snap.runners[0].currentBlockIndex + 1];
      engine.triggerJump('LOCAL', chargeForExactDistance(next.x - cur.x));
      advance(engine, 1.0);
    }
    runner = engine.getSnapshot().runners[0];
    expect(runner.streak).toBe(10);
    expect(runner.comboTier).toBe(3);
    expect(runner.hasShield).toBe(true);

    // Deliberately under-jump onto front lip -> Fire-Butt Rescue saves them onto target block, resets streak & consumes shield!
    const snapBeforeMiss = engine.getSnapshot();
    const curBlock = snapBeforeMiss.blocks[runner.currentBlockIndex];
    const targetBlock = snapBeforeMiss.blocks[runner.currentBlockIndex + 1];
    const frontEdgeMissDist = targetBlock.x - curBlock.x - targetBlock.width * 0.5 - 0.12;
    engine.triggerJump('LOCAL', chargeForExactDistance(frontEdgeMissDist));
    advance(engine, 0.72); // Mid-rescue
    expect(engine.getSnapshot().runners[0].state).toBe('rescuing');

    advance(engine, 0.8); // Post-rescue
    runner = engine.getSnapshot().runners[0];
    expect(runner.alive).toBe(true);
    expect(runner.currentBlockIndex).toBe(targetBlock.index);
    expect(runner.hasShield).toBe(false);
    expect(runner.streak).toBe(0);
    expect(runner.comboTier).toBe(0);
    expect(runner.worldX).toBeCloseTo(targetBlock.x, 2);
  });

  it('triggers all 6 context-sensitive slapstick death reasons and exact Chinese epitaphs', () => {
    // 1. edge-scrape (front lip)
    const e1 = new ParkourRaceEngine(11);
    const b1 = e1.getSnapshot().blocks[1];
    e1.triggerJump('LOCAL', chargeForExactDistance(b1.x - b1.width * 0.5 - 0.1));
    advance(e1, 1.0);
    expect(e1.getSnapshot().runners[0].deathReason).toBe('edge-scrape');
    expect(e1.getSnapshot().runners[0].deathEpitaph).toBe(DEATH_EPITAPHS['edge-scrape']);

    // 2. midair-coyote (middle of abyss)
    const e2 = new ParkourRaceEngine(11);
    e2.triggerJump('LOCAL', chargeForExactDistance(b1.x * 0.45));
    advance(e2, 1.0);
    expect(e2.getSnapshot().runners[0].deathReason).toBe('midair-coyote');
    expect(e2.getSnapshot().runners[0].deathEpitaph).toBe(DEATH_EPITAPHS['midair-coyote']);

    // 3. overshoot-split (far lip of block 1)
    const e3 = new ParkourRaceEngine(11);
    e3.triggerJump('LOCAL', chargeForExactDistance(b1.x + b1.width * 0.5 + 0.12));
    advance(e3, 1.0);
    expect(e3.getSnapshot().runners[0].deathReason).toBe('overshoot-split');
    expect(e3.getSnapshot().runners[0].deathEpitaph).toBe(DEATH_EPITAPHS['overshoot-split']);

    // 4. overcharge-glass
    const e4 = new ParkourRaceEngine(11);
    e4.triggerOvercharge('LOCAL');
    advance(e4, 0.2);
    expect(e4.getSnapshot().runners[0].deathReason).toBe('overcharge-glass');
    expect(e4.getSnapshot().runners[0].deathEpitaph).toBe(DEATH_EPITAPHS['overcharge-glass']);

    // 5. jelly-slip on outer 15% rim of a jelly-pudding block
    const e5 = new ParkourRaceEngine(42);
    e5.ensureBlocksUpTo(30);
    const jellyIdx = e5
      .getSnapshot()
      .blocks.findIndex((b, idx) => idx >= 11 && b.archetype === 'jelly-pudding');
    expect(jellyIdx).toBeGreaterThanOrEqual(11);
    // Walk safely up to block jellyIdx - 2, then intentionally trigger Fire-Butt Rescue onto jellyIdx - 1 so shield is organically consumed before landing on jelly rim!
    for (let idx = 0; idx < jellyIdx - 2; idx += 1) {
      const snap = e5.getSnapshot();
      const cur = snap.blocks[idx];
      const next = snap.blocks[idx + 1];
      e5.triggerJump('LOCAL', chargeForExactDistance(next.x - cur.x));
      advance(e5, 1.0);
    }
    const beforeRescueCur = e5.getSnapshot().blocks[jellyIdx - 2];
    const preJelly = e5.getSnapshot().blocks[jellyIdx - 1];
    // Miss front edge of preJelly while holding shield -> Fire-Butt Rescue lands on preJelly center with hasShield === false!
    e5.triggerJump(
      'LOCAL',
      chargeForExactDistance(preJelly.x - beforeRescueCur.x - preJelly.width * 0.5 - 0.12),
    );
    advance(e5, 1.5);
    expect(e5.getSnapshot().runners[0].currentBlockIndex).toBe(jellyIdx - 1);
    expect(e5.getSnapshot().runners[0].hasShield).toBe(false);

    const jelly = e5.getSnapshot().blocks[jellyIdx];
    // Land at 42% of width from center -> outside 35% caramel cap, inside 50% rim!
    e5.triggerJump('LOCAL', chargeForExactDistance(jelly.x - preJelly.x + jelly.width * 0.42));
    advance(e5, 1.0);
    expect(e5.getSnapshot().runners[0].deathReason).toBe('jelly-slip');
    expect(e5.getSnapshot().runners[0].deathEpitaph).toBe(DEATH_EPITAPHS['jelly-slip']);
  });

  it('handles LOCAL auto-yield on first phone join, + co-play, >10m 5s storm-swept elimination, and 2.5s restart guard', () => {
    const engine = new ParkourRaceEngine(55);

    // First phone takes Slot 1 from idle LOCAL (0.0m)
    engine.ensurePhonePlayer('P-AAA', { nickname: '老爸', animal: 'marmot' });
    expect(engine.getSnapshot().runners).toHaveLength(1);
    expect(engine.getSnapshot().runners[0].actorId).toBe('P-AAA');

    // Second phone joins at 0.0m -> 2 players simultaneous!
    engine.ensurePhonePlayer('P-BBB', { nickname: '宝宝', animal: 'rabbit' });
    expect(engine.getSnapshot().runners).toHaveLength(2);

    // Enable car co-play -> LOCAL joins Slot 3
    engine.enableLocalCoPlay();
    expect(engine.getSnapshot().runners).toHaveLength(3);

    // Advance P-AAA past 12m while P-BBB and LOCAL stay at 0m
    while (engine.getSnapshot().runners[0].worldX < 12) {
      const snap = engine.getSnapshot();
      const p1 = snap.runners.find((r) => r.actorId === 'P-AAA')!;
      const cur = snap.blocks[p1.currentBlockIndex];
      const next = snap.blocks[p1.currentBlockIndex + 1];
      engine.triggerJump('P-AAA', chargeForExactDistance(next.x - cur.x));
      advance(engine, 1.0);
    }

    // Latecomer phone joining after leader >= 10m goes to waiting queue
    engine.ensurePhonePlayer('P-LATE', { nickname: '后排迟到' });
    expect(engine.getSnapshot().runners).toHaveLength(3);
    expect(engine.getSnapshot().waitingPhoneIds).toContain('P-LATE');

    // Wait 5.2s -> P-BBB and LOCAL get storm-swept eliminated!
    advance(engine, 5.2);
    const midSnap = engine.getSnapshot();
    const p2 = midSnap.runners.find((r) => r.actorId === 'P-BBB')!;
    expect(p2.deathReason).toBe('storm-swept');
    expect(p2.deathEpitaph).toBe(DEATH_EPITAPHS['storm-swept']);

    // Now P-AAA overcharges -> round enters gameover with 2.5s remote restart cooldown
    engine.triggerOvercharge('P-AAA');
    advance(engine, 1.4);
    const overSnap = engine.getSnapshot();
    expect(overSnap.phase).toBe('gameover');
    expect(overSnap.restartCooldownSec).toBeGreaterThan(1.5);
    expect(engine.canAcceptRemoteRestart()).toBe(false);

    // After 2.6s -> remote restart unlocked!
    advance(engine, 2.6);
    expect(engine.canAcceptRemoteRestart()).toBe(true);

    // Reset round brings P-LATE onto the starting block!
    engine.resetRound();
    expect(engine.getSnapshot().runners.some((r) => r.actorId === 'P-LATE')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('playing');
  });

  it('computes dynamic leader camera framing within 11.5..15.5 Z across solo and multiplayer spread', () => {
    const soloCam = computeParkourCameraTarget(10, 10, 1);
    expect(soloCam.camZ).toBeCloseTo(11.5, 2);
    expect(soloCam.camX).toBeGreaterThan(10);

    const spreadCam = computeParkourCameraTarget(20, 10, 2);
    expect(spreadCam.camZ).toBeCloseTo(15.5, 2);
  });
});
