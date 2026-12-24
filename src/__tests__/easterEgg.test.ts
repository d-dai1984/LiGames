import { describe, expect, it, vi } from 'vitest';
import {
  EASTER_EGG_CATALOG,
  type EasterEggId,
} from '../apps/decibel-zoo/types';
import {
  EasterEggController,
  createEmptyEasterEggFrame,
} from '../apps/decibel-zoo/easterEggEngine';

describe('Decibel Zoo 8 multi-touch easter egg gesture engine', () => {
  it('exposes full 8-egg catalog and clean empty initial frame', () => {
    expect(EASTER_EGG_CATALOG).toHaveLength(8);
    expect(new Set(EASTER_EGG_CATALOG.map((e) => e.id)).size).toBe(8);

    const empty = createEmptyEasterEggFrame();
    expect(empty.activeEgg).toBeNull();
    expect(empty.eggPhase).toBe('idle');
    expect(empty.squashX).toBe(1);
    expect(empty.squashY).toBe(1);
    expect(empty.comicBubbleText).toBeNull();
  });

  it('1) triggers three-finger-disco for 3.2s when totalStagePointers >= 3', () => {
    const discovered: EasterEggId[] = [];
    const ctrl = new EasterEggController({
      onDiscover: (id) => discovered.push(id),
    });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: 0,
      localY: 0,
      totalStagePointers: 3,
      nowMs: 1000,
    });

    const f1 = ctrl.step(1 / 60, 30);
    expect(f1.activeEgg).toBe('three-finger-disco');
    expect(f1.eggPhase).toBe('active');
    expect(f1.comicBubbleText).toBeTruthy();
    expect(discovered).toContain('three-finger-disco');

    // Still active at 2.0s, finishes after 3.2s
    let frame = f1;
    for (let i = 0; i < 120; i += 1) {
      frame = ctrl.step(1 / 60, 30);
    }
    expect(frame.activeEgg).toBe('three-finger-disco');

    for (let i = 0; i < 90; i += 1) {
      frame = ctrl.step(1 / 60, 30);
    }
    expect(frame.activeEgg).toBeNull();
  });

  it('2) maps 2-finger pinch-squash live into squashX/squashY and springs back on release', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: -0.2,
      localY: 0.1,
      totalStagePointers: 1,
      nowMs: 1000,
    });
    ctrl.onPointerDown({
      pointerId: 2,
      localX: 0.2,
      localY: 0.1,
      totalStagePointers: 2,
      nowMs: 1020,
    });

    // Stretch wide horizontally
    ctrl.onPointerMove({
      pointerId: 1,
      localX: -0.5,
      localY: 0.1,
      totalStagePointers: 2,
      nowMs: 1080,
    });
    ctrl.onPointerMove({
      pointerId: 2,
      localX: 0.5,
      localY: 0.1,
      totalStagePointers: 2,
      nowMs: 1100,
    });

    const stretched = ctrl.step(1 / 60, 30);
    expect(stretched.activeEgg).toBe('pinch-squash');
    expect(stretched.squashX).toBeGreaterThan(1.4);
    expect(stretched.squashX).toBeLessThanOrEqual(1.85);
    expect(stretched.squashY).toBeLessThan(1);
    expect(stretched.squashY).toBeGreaterThanOrEqual(0.55);
    expect(onDiscover).toHaveBeenCalledWith('pinch-squash');

    // Release pointers -> elastic snap-back toward (1, 1)
    ctrl.onPointerUp(1, 1200);
    ctrl.onPointerUp(2, 1200);

    let settled = stretched;
    for (let i = 0; i < 60; i += 1) {
      settled = ctrl.step(1 / 60, 30);
    }
    expect(settled.activeEgg).toBeNull();
    expect(settled.squashX).toBeCloseTo(1, 1);
    expect(settled.squashY).toBeCloseTo(1, 1);
  });

  it('3) triggers dodge-poke away from tap side on quick face tap and chains faster dodges', () => {
    const discovered: EasterEggId[] = [];
    const ctrl = new EasterEggController({
      onDiscover: (id) => discovered.push(id),
    });

    // Quick tap on right cheek (localX = +0.25) -> must dodge LEFT (dodgeX < 0)
    ctrl.onPointerDown({
      pointerId: 1,
      localX: 0.25,
      localY: 0.1,
      totalStagePointers: 1,
      nowMs: 1000,
    });
    ctrl.onPointerUp(1, 1080);

    const f1 = ctrl.step(1 / 60, 30);
    expect(f1.activeEgg).toBe('dodge-poke');
    expect(f1.dodgeX).toBeLessThan(-0.5);
    expect(Math.abs(f1.dodgeTilt)).toBeGreaterThan(0.3);
    expect(f1.comicBubbleText).toBeTruthy();
    expect(discovered).toEqual(['dodge-poke']);

    // Chain second tap on left cheek -> dodges RIGHT (dodgeX > 0)
    ctrl.onPointerDown({
      pointerId: 2,
      localX: -0.25,
      localY: 0.05,
      totalStagePointers: 1,
      nowMs: 1300,
    });
    ctrl.onPointerUp(2, 1370);

    const f2 = ctrl.step(1 / 60, 30);
    expect(f2.activeEgg).toBe('dodge-poke');
    expect(f2.dodgeX).toBeGreaterThan(0.5);
  });

  it('4) triggers tickle-laugh on rapid back-and-forth zig-zag rub in lower body area', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: 0,
      localY: -0.2,
      totalStagePointers: 1,
      nowMs: 1000,
    });

    const xs = [0.16, -0.16, 0.18, -0.18, 0.18];
    xs.forEach((x, idx) => {
      ctrl.onPointerMove({
        pointerId: 1,
        localX: x,
        localY: -0.2,
        totalStagePointers: 1,
        nowMs: 1060 + idx * 70,
      });
    });

    const f = ctrl.step(1 / 60, 30);
    expect(f.activeEgg).toBe('tickle-laugh');
    expect(f.eggPhase).toBe('active');
    expect(onDiscover).toHaveBeenCalledWith('tickle-laugh');
  });

  it('5) triggers dizzy-spin on 1.5+ circular swirls (>= 3*PI) around face center', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    const steps = 36;
    const totalAngle = 3.4 * Math.PI;
    const radius = 0.35;

    for (let i = 0; i <= steps; i += 1) {
      const theta = (i / steps) * totalAngle;
      const localX = Math.cos(theta) * radius;
      const localY = 0.05 + Math.sin(theta) * radius;
      const nowMs = 2000 + i * 35;

      if (i === 0) {
        ctrl.onPointerDown({
          pointerId: 1,
          localX,
          localY,
          totalStagePointers: 1,
          nowMs,
        });
      } else {
        ctrl.onPointerMove({
          pointerId: 1,
          localX,
          localY,
          totalStagePointers: 1,
          nowMs,
        });
      }
    }

    const f = ctrl.step(1 / 60, 30);
    expect(f.activeEgg).toBe('dizzy-spin');
    expect(f.eggPhase).toBe('active');
    expect(onDiscover).toHaveBeenCalledWith('dizzy-spin');
  });

  it('6) triggers sneeze-blast windup after 0.55s nose hold, then fires active sneeze blast', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: 0.02,
      localY: 0.03,
      totalStagePointers: 1,
      nowMs: 3000,
    });

    // Advance 0.60s holding nose still
    let frame = ctrl.getFrame();
    for (let i = 0; i < 36; i += 1) {
      frame = ctrl.step(1 / 60, 30);
    }

    expect(frame.activeEgg).toBe('sneeze-blast');
    expect(frame.eggPhase).toBe('windup');
    expect(frame.comicBubbleText).toBe('阿…阿…');
    expect(onDiscover).toHaveBeenCalledWith('sneeze-blast');

    // Advance 0.70s -> transitions from 0.65s windup into active "阿嚏!!"
    for (let i = 0; i < 42; i += 1) {
      frame = ctrl.step(1 / 60, 30);
    }
    expect(frame.activeEgg).toBe('sneeze-blast');
    expect(frame.eggPhase).toBe('active');
    expect(frame.comicBubbleText).toBe('阿嚏!!');
  });

  it('7) triggers boop-boing pancake squish on downward drag and rocket launch on release', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: 0,
      localY: 0.25,
      totalStagePointers: 1,
      nowMs: 4000,
    });
    ctrl.onPointerMove({
      pointerId: 1,
      localX: 0.02,
      localY: -0.1,
      totalStagePointers: 1,
      nowMs: 4120,
    });

    const windup = ctrl.step(1 / 60, 30);
    expect(windup.activeEgg).toBe('boop-boing');
    expect(windup.eggPhase).toBe('windup');
    expect(windup.squashY).toBeCloseTo(0.48, 2);
    expect(windup.squashX).toBeCloseTo(1.45, 2);

    // Release -> launches rocket active phase for 1.1s
    ctrl.onPointerUp(1, 4250);
    const launch = ctrl.step(1 / 60, 30);
    expect(launch.activeEgg).toBe('boop-boing');
    expect(launch.eggPhase).toBe('active');
    expect(onDiscover).toHaveBeenCalledWith('boop-boing');
  });

  it('8) triggers pat-sleep-bubble on slow gentle forehead petting and pops bubble on loud sound or poke', () => {
    const onDiscover = vi.fn();
    const ctrl = new EasterEggController({ onDiscover });

    ctrl.onPointerDown({
      pointerId: 1,
      localX: -0.25,
      localY: 0.42,
      totalStagePointers: 1,
      nowMs: 5000,
    });

    // Gentle horizontal petting for ~0.9s across top of head
    for (let i = 1; i <= 18; i += 1) {
      const localX = -0.25 + (i <= 9 ? i * 0.055 : (18 - i) * 0.055);
      ctrl.onPointerMove({
        pointerId: 1,
        localX,
        localY: 0.42,
        totalStagePointers: 1,
        nowMs: 5000 + i * 50,
      });
    }

    const sleeping = ctrl.step(1 / 60, 30);
    expect(sleeping.activeEgg).toBe('pat-sleep-bubble');
    expect(sleeping.eggPhase).toBe('active');
    expect(onDiscover).toHaveBeenCalledWith('pat-sleep-bubble');

    // Loud sound (>= 68 dB) pops bubble with startled jump!
    const startled = ctrl.step(1 / 60, 74);
    expect(startled.activeEgg).toBeNull();
    expect(startled.dodgeY).toBeGreaterThan(0.1);
    expect(startled.comicBubbleText).toBeTruthy();

    // Also verify triggerEgg helper works for QA/testing
    const manual = ctrl.triggerEgg('pat-sleep-bubble');
    expect(manual.activeEgg).toBe('pat-sleep-bubble');
  });
});
