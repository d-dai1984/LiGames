import { describe, expect, it, vi } from 'vitest';
import {
  ANIMAL_LIST,
  type ZooSpringFrame,
} from '../apps/decibel-zoo/types';
import {
  ZooSpringEngine,
  createInitialZooSpringFrame,
} from '../apps/decibel-zoo/springEngine';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  DEFAULT_MQTT_LINES,
  onRemoteAnimalCommand,
  type RemoteAnimalId,
  type RemoteCmdPacket,
} from '../systems/audio/RemoteMicBridge';

function runSteps(
  engine: ZooSpringEngine,
  count: number,
  input: { db: number; touchBoost?: number; dt: number },
): ZooSpringFrame[] {
  const frames: ZooSpringFrame[] = [];
  for (let i = 0; i < count; i += 1) {
    frames.push(engine.step(input));
  }
  return frames;
}

describe('Decibel Zoo spring physics & RemoteMicBridge commands', () => {
  it('defines all 5 cartoon animals with marmot first and expected accents', () => {
    expect(ANIMAL_LIST.map((a) => a.id)).toEqual([
      'marmot',
      'giraffe',
      'rabbit',
      'elephant',
      'monkey',
    ]);
    expect(ANIMAL_LIST[0].accentColor).toBe('#C68B59');
    expect(ANIMAL_LIST[1].accentColor).toBe('#F7C331');
    expect(ANIMAL_LIST[2].accentColor).toBe('#FF9EB5');
    expect(ANIMAL_LIST[3].accentColor).toBe('#94A3B8');
    expect(ANIMAL_LIST[4].accentColor).toBe('#D97736');

    const initial = createInitialZooSpringFrame();
    expect(initial.db).toBe(30);
    expect(initial.stretch).toBe(0);
    expect(initial.isBursting).toBe(false);
    expect(initial.tier).toBe('calm');
  });

  it('maps calm, talk, and shout decibels into monotonic nonlinear stretch responses', () => {
    const calmEngine = new ZooSpringEngine();
    const calmFrames = runSteps(calmEngine, 90, { db: 36, dt: 1 / 60 });
    const calmFinal = calmFrames[calmFrames.length - 1];

    const talkEngine = new ZooSpringEngine();
    const talkFrames = runSteps(talkEngine, 90, { db: 60, dt: 1 / 60 });
    const talkFinal = talkFrames[talkFrames.length - 1];

    const shoutEngine = new ZooSpringEngine();
    const shoutFrames = runSteps(shoutEngine, 60, { db: 80, dt: 1 / 60 });
    const shoutFinal = shoutFrames[shoutFrames.length - 1];

    expect(calmFinal.stretch).toBeCloseTo(0, 2);
    expect(calmFinal.tier).toBe('calm');

    expect(talkFinal.stretch).toBeGreaterThanOrEqual(0.25);
    expect(talkFinal.stretch).toBeLessThanOrEqual(0.55);
    expect(talkFinal.tier).toBe('talk');

    expect(shoutFinal.stretch).toBeGreaterThanOrEqual(0.6);
    expect(shoutFinal.stretch).toBeLessThanOrEqual(1.1);
    expect(shoutFinal.tier).toBe('shout');
    expect(shoutFinal.jitter).toBeGreaterThan(talkFinal.jitter);
  });

  it('produces juicy underdamped spring overshoot bounce-back when shout drops to silence', () => {
    const engine = new ZooSpringEngine();

    // Drive animal to high stretch
    const shoutFrames = runSteps(engine, 40, { db: 84, dt: 1 / 60 });
    const peakStretch = shoutFrames[shoutFrames.length - 1].stretch;
    expect(peakStretch).toBeGreaterThan(0.75);

    // Immediately drop to silence and observe elastic rebound
    const releaseFrames = runSteps(engine, 120, { db: 30, dt: 1 / 60 });
    const minStretch = Math.min(...releaseFrames.map((f) => f.stretch));
    const minIndex = releaseFrames.findIndex((f) => f.stretch === minStretch);
    const afterReboundMax = Math.max(
      ...releaseFrames.slice(minIndex + 1, minIndex + 40).map((f) => f.stretch),
    );
    const settled = releaseFrames[releaseFrames.length - 1];

    // Must undershoot below zero (clamped >= -0.18) and bounce back upward before settling near 0
    expect(minStretch).toBeLessThan(-0.04);
    expect(minStretch).toBeGreaterThanOrEqual(-0.18);
    expect(afterReboundMax).toBeGreaterThan(0.01);
    expect(Math.abs(settled.stretch)).toBeLessThan(0.03);
  });

  it('accumulates burstCharge on loud sound, triggers 3.2s isBursting, then resets burstCharge to 0', () => {
    const engine = new ZooSpringEngine();

    // Charge with loud shout (90 dB) until burst triggers
    let triggeredFrame: ZooSpringFrame | null = null;
    for (let i = 0; i < 180; i += 1) {
      const f = engine.step({ db: 90, dt: 1 / 60 });
      if (f.isBursting) {
        triggeredFrame = f;
        break;
      }
    }

    expect(triggeredFrame).not.toBeNull();
    expect(triggeredFrame!.isBursting).toBe(true);
    expect(triggeredFrame!.burstRemainingSec).toBeCloseTo(3.2, 2);
    expect(triggeredFrame!.tier).toBe('burst');

    // Advance 1.6s in silence — should still be bursting with ~1.6s left and stretch near burst target
    const midBurstFrames = runSteps(engine, 96, { db: 30, dt: 1 / 60 });
    const midBurst = midBurstFrames[midBurstFrames.length - 1];
    expect(midBurst.isBursting).toBe(true);
    expect(midBurst.burstRemainingSec).toBeGreaterThan(1.4);
    expect(midBurst.burstRemainingSec).toBeLessThan(1.8);
    expect(midBurst.stretch).toBeGreaterThan(1.0);
    expect(midBurst.stretch).toBeLessThanOrEqual(1.55);

    // Advance another 1.8s in silence — burst should finish and reset burstCharge to 0
    const postBurstFrames = runSteps(engine, 108, { db: 30, dt: 1 / 60 });
    const postBurst = postBurstFrames[postBurstFrames.length - 1];
    expect(postBurst.isBursting).toBe(false);
    expect(postBurst.burstRemainingSec).toBe(0);
    expect(postBurst.burstCharge).toBe(0);
  });

  it('decays burstCharge slowly when calm and supports resetPeak, reset, and triggerManualBurst', () => {
    const engine = new ZooSpringEngine();
    runSteps(engine, 30, { db: 82, dt: 1 / 60 });
    const charged = engine.step({ db: 82, dt: 1 / 60 });
    expect(charged.burstCharge).toBeGreaterThan(0.2);
    expect(charged.peakDb).toBe(82);

    const decayedFrames = runSteps(engine, 60, { db: 35, dt: 1 / 60 });
    const decayed = decayedFrames[decayedFrames.length - 1];
    expect(decayed.burstCharge).toBeLessThan(charged.burstCharge);

    engine.resetPeak();
    const afterPeakReset = engine.step({ db: 35, dt: 1 / 60 });
    expect(afterPeakReset.peakDb).toBe(35);

    engine.triggerManualBurst();
    const burstStep = engine.step({ db: 30, dt: 1 / 60 });
    expect(burstStep.isBursting).toBe(true);
    expect(burstStep.burstRemainingSec).toBeCloseTo(3.2 - 1 / 60, 2);

    engine.reset();
    const resetStep = engine.step({ db: 30, dt: 0 });
    expect(resetStep.isBursting).toBe(false);
    expect(resetStep.stretch).toBe(0);
    expect(resetStep.burstCharge).toBe(0);
  });

  it('responds to touchBoost in silence and charges burst when touchBoost >= 0.75', () => {
    const engine = new ZooSpringEngine();

    // Dragging at 0.5 stretches animal even at 30 dB silence
    const midTouchFrames = runSteps(engine, 45, {
      db: 30,
      touchBoost: 0.5,
      dt: 1 / 60,
    });
    const midTouch = midTouchFrames[midTouchFrames.length - 1];
    expect(midTouch.stretch).toBeGreaterThan(0.45);
    expect(midTouch.touchBoost).toBe(0.5);
    expect(midTouch.burstCharge).toBe(0);

    // Holding touchBoost = 1.0 charges and triggers burst in complete silence
    let bursted = false;
    for (let i = 0; i < 120; i += 1) {
      const f = engine.step({ db: 30, touchBoost: 1, dt: 1 / 60 });
      if (f.isBursting) {
        bursted = true;
        break;
      }
    }
    expect(bursted).toBe(true);
  });

  it('maintains consistent spring behavior across 60Hz and 90Hz frame rates and clamps huge dt', () => {
    const engine60 = new ZooSpringEngine();
    const engine90 = new ZooSpringEngine();

    const f60 = runSteps(engine60, 30, { db: 78, dt: 1 / 60 });
    const f90 = runSteps(engine90, 45, { db: 78, dt: 1 / 90 });

    expect(f60[f60.length - 1].stretch).toBeCloseTo(
      f90[f90.length - 1].stretch,
      1,
    );

    // Huge dt (e.g. tab switch 5s) must be clamped cleanly with no NaN or runaway
    const spiked = engine60.step({ db: 95, dt: 5.0 });
    expect(Number.isFinite(spiked.stretch)).toBe(true);
    expect(spiked.stretch).toBeLessThanOrEqual(1.55);
    expect(spiked.stretch).toBeGreaterThanOrEqual(-0.18);
  });

  it('bumps phone join URL to v=5 and deduplicates remote animal commands across parallel lines', () => {
    const url = buildPhoneJoinUrl('ROOM88');
    expect(url).toContain('room=ROOM88');
    expect(url).toContain('v=5');

    const globalReceived: RemoteAnimalId[] = [];
    const unsubscribe = onRemoteAnimalCommand((animal) => {
      globalReceived.push(animal);
    });
    const localCallback = vi.fn();

    const receiver = new CarMicReceiver(
      'ROOM88',
      () => {},
      undefined,
      localCallback,
    );
    const handleIncoming = (
      receiver as unknown as {
        handleIncoming: (
          payload: string,
          broker: (typeof DEFAULT_MQTT_LINES)[number],
        ) => void;
      }
    ).handleIncoming.bind(receiver);

    const cmd: RemoteCmdPacket = {
      t: 'cmd',
      phoneId: 'P-TEST',
      sentAt: 1735000000001,
      animal: 'elephant',
    };
    const serialized = JSON.stringify(cmd);

    // Arrive over all 3 parallel MQTT lines — must only fire once!
    handleIncoming(serialized, DEFAULT_MQTT_LINES[0]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[1]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[2]);

    // Different sentAt fires again
    handleIncoming(
      JSON.stringify({ ...cmd, sentAt: 1735000000002, animal: 'rabbit' }),
      DEFAULT_MQTT_LINES[0],
    );

    unsubscribe();
    // After unsubscribe, global listener no longer receives commands
    handleIncoming(
      JSON.stringify({ ...cmd, sentAt: 1735000000003, animal: 'monkey' }),
      DEFAULT_MQTT_LINES[0],
    );

    expect(globalReceived).toEqual(['elephant', 'rabbit']);
    expect(localCallback).toHaveBeenCalledTimes(3);
    expect(localCallback).toHaveBeenNthCalledWith(1, 'elephant');
    expect(localCallback).toHaveBeenNthCalledWith(2, 'rabbit');
    expect(localCallback).toHaveBeenNthCalledWith(3, 'monkey');

    receiver.close();
  });
});
