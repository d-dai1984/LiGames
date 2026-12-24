import { describe, expect, it, vi } from 'vitest';
import {
  ANIMAL_LIST,
  ANIMAL_VOCAL_PROFILES,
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

describe('Decibel Zoo V3 differentiated sensitivity, taunt, spring physics & RemoteMicBridge', () => {
  it('defines all 5 animals with vocal sensitivity profiles, wakeDb, and clean initial frame', () => {
    expect(ANIMAL_LIST.map((a) => a.id)).toEqual([
      'marmot',
      'giraffe',
      'rabbit',
      'elephant',
      'monkey',
    ]);
    expect(ANIMAL_VOCAL_PROFILES.rabbit.wakeDb).toBe(55);
    expect(ANIMAL_VOCAL_PROFILES.monkey.wakeDb).toBe(58);
    expect(ANIMAL_VOCAL_PROFILES.giraffe.wakeDb).toBe(61);
    expect(ANIMAL_VOCAL_PROFILES.marmot.wakeDb).toBe(63);
    expect(ANIMAL_VOCAL_PROFILES.elephant.wakeDb).toBe(66);

    for (const meta of ANIMAL_LIST) {
      const profile = ANIMAL_VOCAL_PROFILES[meta.id];
      expect(meta.wakeDb).toBe(profile.wakeDb);
      expect(meta.sensitivityTag).toBe(profile.sensitivityTag);
      expect(profile.tauntPhrases.length).toBeGreaterThanOrEqual(2);
    }

    const initial = createInitialZooSpringFrame();
    expect(initial.db).toBe(30);
    expect(initial.stretch).toBe(0);
    expect(initial.isBursting).toBe(false);
    expect(initial.tier).toBe('calm');
    expect(initial.tauntIntensity).toBe(0);
    expect(initial.escalationLevel).toBe(0);
    expect(initial.tauntBubbleText).toBeNull();
  });

  it('keeps stretch === 0 and enters smug taunt mode with 1.3s linger on weak 50 dB voice', () => {
    const engine = new ZooSpringEngine('marmot');

    // Feed 50 dB weak voice for 0.5s
    const tauntFrames = runSteps(engine, 30, { db: 50, dt: 1 / 60 });
    const peakTaunt = tauntFrames[tauntFrames.length - 1];

    expect(peakTaunt.stretch).toBe(0);
    expect(peakTaunt.tier).toBe('taunt');
    expect(peakTaunt.escalationLevel).toBe(0);
    expect(peakTaunt.tauntIntensity).toBeGreaterThan(0.75);
    expect(peakTaunt.tauntBubbleText).toBeTruthy();
    expect(peakTaunt.burstCharge).toBe(0);

    // Silence for 0.6s -> should still be lingering smugly
    const midLinger = runSteps(engine, 36, { db: 30, dt: 1 / 60 });
    expect(midLinger[midLinger.length - 1].tier).toBe('taunt');
    expect(midLinger[midLinger.length - 1].tauntBubbleText).toBeTruthy();

    // Another 1.0s silence -> linger finishes and returns smoothly to calm
    const postLinger = runSteps(engine, 60, { db: 30, dt: 1 / 60 });
    const settled = postLinger[postLinger.length - 1];
    expect(settled.tier).toBe('calm');
    expect(settled.tauntBubbleText).toBeNull();
    expect(settled.tauntIntensity).toBeLessThan(0.05);
  });

  it('differentiates sensitivity across animals: at 58 dB rabbit wakes (Lv.1+) while elephant still taunts', () => {
    const rabbit = new ZooSpringEngine('rabbit');
    const elephant = new ZooSpringEngine('elephant');

    const rabbitFrames = runSteps(rabbit, 45, { db: 58, dt: 1 / 60 });
    const elephantFrames = runSteps(elephant, 45, { db: 58, dt: 1 / 60 });

    const rFinal = rabbitFrames[rabbitFrames.length - 1];
    const eFinal = elephantFrames[elephantFrames.length - 1];

    expect(rFinal.escalationLevel).toBeGreaterThanOrEqual(1);
    expect(rFinal.stretch).toBeGreaterThan(0.08);
    expect(rFinal.tier).not.toBe('taunt');
    expect(rFinal.tauntBubbleText).toBeNull();

    expect(eFinal.stretch).toBe(0);
    expect(eFinal.tier).toBe('taunt');
    expect(eFinal.escalationLevel).toBe(0);
    expect(eFinal.tauntIntensity).toBeGreaterThan(0.75);
    expect(eFinal.tauntBubbleText).toBeTruthy();
    expect(eFinal.burstCharge).toBe(0);
  });

  it('escalates monotonically through Lv.1 < Lv.2 < Lv.3 < Lv.4 as volume increases', () => {
    const lv1Engine = new ZooSpringEngine('marmot');
    const lv1 = runSteps(lv1Engine, 60, { db: 67, dt: 1 / 60 }).pop()!;

    const lv2Engine = new ZooSpringEngine('marmot');
    const lv2 = runSteps(lv2Engine, 60, { db: 78, dt: 1 / 60 }).pop()!;

    const lv3Engine = new ZooSpringEngine('marmot');
    const lv3 = runSteps(lv3Engine, 40, { db: 92, dt: 1 / 60 }).pop()!;

    const lv4Engine = new ZooSpringEngine('marmot');
    lv4Engine.triggerManualBurst();
    const lv4 = runSteps(lv4Engine, 45, { db: 95, dt: 1 / 60 }).pop()!;

    expect(lv1.escalationLevel).toBe(1);
    expect(lv1.tier).toBe('talk');
    expect(lv1.burstCharge).toBe(0);

    expect(lv2.escalationLevel).toBe(2);
    expect(lv2.tier).toBe('shout');
    expect(lv2.burstCharge).toBe(0);

    expect(lv3.escalationLevel).toBe(3);
    expect(lv3.tier).toBe('shout');

    expect(lv4.escalationLevel).toBe(4);
    expect(lv4.tier).toBe('burst');
    expect(lv4.isBursting).toBe(true);

    expect(lv1.stretch).toBeLessThan(lv2.stretch);
    expect(lv2.stretch).toBeLessThan(lv3.stretch);
    expect(lv3.stretch).toBeLessThan(lv4.stretch);
  });

  it('produces juicy underdamped spring overshoot bounce-back when shout drops to silence', () => {
    const engine = new ZooSpringEngine('marmot');

    const shoutFrames = runSteps(engine, 40, { db: 94, dt: 1 / 60 });
    const peakStretch = shoutFrames[shoutFrames.length - 1].stretch;
    expect(peakStretch).toBeGreaterThan(0.7);

    const releaseFrames = runSteps(engine, 120, { db: 30, dt: 1 / 60 });
    const minStretch = Math.min(...releaseFrames.map((f) => f.stretch));
    const minIndex = releaseFrames.findIndex((f) => f.stretch === minStretch);
    const afterReboundMax = Math.max(
      ...releaseFrames.slice(minIndex + 1, minIndex + 40).map((f) => f.stretch),
    );
    const settled = releaseFrames[releaseFrames.length - 1];

    expect(minStretch).toBeLessThan(-0.04);
    expect(minStretch).toBeGreaterThanOrEqual(-0.18);
    expect(afterReboundMax).toBeGreaterThan(0.01);
    expect(Math.abs(settled.stretch)).toBeLessThan(0.03);
  });

  it('charges burst only above animal burstDb, triggers 3.2s isBursting, then resets burstCharge to 0', () => {
    const engine = new ZooSpringEngine('marmot');

    // Below burstDb (83) -> burstCharge stays 0
    const subBurst = runSteps(engine, 60, { db: 80, dt: 1 / 60 }).pop()!;
    expect(subBurst.burstCharge).toBe(0);
    expect(subBurst.isBursting).toBe(false);

    // Above burstDb (94) -> charges and triggers 3.2s burst
    let triggeredFrame: ZooSpringFrame | null = null;
    for (let i = 0; i < 180; i += 1) {
      const f = engine.step({ db: 94, dt: 1 / 60 });
      if (f.isBursting) {
        triggeredFrame = f;
        break;
      }
    }

    expect(triggeredFrame).not.toBeNull();
    expect(triggeredFrame!.isBursting).toBe(true);
    expect(triggeredFrame!.burstRemainingSec).toBeCloseTo(3.2, 2);
    expect(triggeredFrame!.escalationLevel).toBe(4);
    expect(triggeredFrame!.tier).toBe('burst');

    // Mid-burst after 1.6s silence
    const midBurst = runSteps(engine, 96, { db: 30, dt: 1 / 60 }).pop()!;
    expect(midBurst.isBursting).toBe(true);
    expect(midBurst.stretch).toBeGreaterThan(1.0);
    expect(midBurst.stretch).toBeLessThanOrEqual(1.55);

    // Post-burst after another 1.8s silence
    const postBurst = runSteps(engine, 108, { db: 30, dt: 1 / 60 }).pop()!;
    expect(postBurst.isBursting).toBe(false);
    expect(postBurst.burstRemainingSec).toBe(0);
    expect(postBurst.burstCharge).toBe(0);
  });

  it('supports setAnimal, triggerManualTaunt, touchBoost, and 60Hz/90Hz frame-rate consistency', () => {
    const engine = new ZooSpringEngine('marmot');
    engine.setAnimal('giraffe');
    expect(engine.getAnimal()).toBe('giraffe');

    engine.triggerManualTaunt();
    const taunt = engine.step({ db: 30, dt: 1 / 60 });
    expect(taunt.tier).toBe('taunt');
    expect(taunt.tauntIntensity).toBeGreaterThan(0.8);
    expect(ANIMAL_VOCAL_PROFILES.giraffe.tauntPhrases).toContain(
      taunt.tauntBubbleText,
    );

    // Touch boost wakes animal cleanly in silence and charges burst at >= 0.78
    const touchFrame = runSteps(engine, 30, {
      db: 30,
      touchBoost: 0.5,
      dt: 1 / 60,
    }).pop()!;
    expect(touchFrame.stretch).toBeGreaterThan(0.35);
    expect(touchFrame.escalationLevel).toBeGreaterThanOrEqual(2);

    let bursted = false;
    for (let i = 0; i < 120; i += 1) {
      if (engine.step({ db: 30, touchBoost: 1, dt: 1 / 60 }).isBursting) {
        bursted = true;
        break;
      }
    }
    expect(bursted).toBe(true);

    // 60Hz vs 90Hz consistency + huge dt clamp
    const e60 = new ZooSpringEngine('monkey');
    const e90 = new ZooSpringEngine('monkey');
    const f60 = runSteps(e60, 30, { db: 82, dt: 1 / 60 }).pop()!;
    const f90 = runSteps(e90, 45, { db: 82, dt: 1 / 90 }).pop()!;
    expect(f60.stretch).toBeCloseTo(f90.stretch, 1);

    const spiked = e60.step({ db: 100, dt: 5.0 });
    expect(Number.isFinite(spiked.stretch)).toBe(true);
    expect(spiked.stretch).toBeLessThanOrEqual(1.55);
    expect(spiked.stretch).toBeGreaterThanOrEqual(-0.18);
  });

  it('generates a clean versionless phone join URL and deduplicates remote animal commands across parallel lines', () => {
    const url = buildPhoneJoinUrl('ROOM88');
    expect(url).toContain('room=ROOM88');
    expect(url).not.toContain('v=');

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
      animal: 'marmot',
    };
    const serialized = JSON.stringify(cmd);

    handleIncoming(serialized, DEFAULT_MQTT_LINES[0]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[1]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[2]);

    handleIncoming(
      JSON.stringify({ ...cmd, sentAt: 1735000000002, animal: 'rabbit' }),
      DEFAULT_MQTT_LINES[0],
    );

    unsubscribe();
    handleIncoming(
      JSON.stringify({ ...cmd, sentAt: 1735000000003, animal: 'monkey' }),
      DEFAULT_MQTT_LINES[0],
    );

    expect(globalReceived).toEqual(['marmot', 'rabbit']);
    expect(localCallback).toHaveBeenCalledTimes(3);
    receiver.close();
  });
});
