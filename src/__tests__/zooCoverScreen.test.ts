import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ZooCoverScreen } from '../apps/decibel-zoo/ZooCoverScreen';
import { describe, expect, it } from 'vitest';
import { resolveSessionEffectiveDb } from '../apps/decibel-zoo/DecibelZooApp';

describe('Decibel Zoo start cover screen gating', () => {
  it('clamps effective dB to 30 until sessionPhase enters playing', () => {
    expect(resolveSessionEffectiveDb('cover', 95)).toBe(30);
    expect(resolveSessionEffectiveDb('starting', 95)).toBe(30);
    expect(resolveSessionEffectiveDb('playing', 84.5)).toBe(84.5);
    expect(resolveSessionEffectiveDb('playing', 30)).toBe(30);
  });

  it('initializes sessionPhase to cover and gates ZooCanvasStage behind sessionPhase !== cover', () => {
    const appPath = path.resolve(
      process.cwd(),
      'src/apps/decibel-zoo/DecibelZooApp.tsx',
    );
    const source = fs.readFileSync(appPath, 'utf8');

    expect(source).toMatch(/useState<ZooSessionPhase>\(\s*'cover'\s*\)/);
    expect(source).toContain("sessionPhase !== 'cover'");
    expect(source).toContain('<ZooCanvasStage');
    expect(source).toContain('<ZooCoverScreen');
  });

  it('displays title and start CTA on ZooCoverScreen without spoiling hidden easter egg triggers', () => {
    const noop = () => {};
    const source = renderToStaticMarkup(createElement(ZooCoverScreen, {
      isFullscreen: false,
      discoveredEggsCount: 0,
      totalEggsCount: 8,
      phoneCount: 0,
      onStartGame: noop,
      onOpenQrModal: noop,
      onOpenEggs: noop,
      onBackToHub: noop,
      onToggleFullscreen: noop,
    }));

    expect(source).toContain('分贝疯狂动物园');
    expect(source).toContain('开始游戏');
    expect(source).toContain('扫码开麦');

    const forbiddenSpoilers = [
      '三指',
      '双指',
      '挠痒痒',
      '转圈圈',
      '鼻涕泡',
      '摸头杀',
      '凌波微步',
      'dodge-poke',
      'tickle-laugh',
      'pinch-squash',
      'dizzy-spin',
      'sneeze-blast',
      'boop-boing',
      'three-finger-disco',
      'pat-sleep-bubble',
    ];
    for (const spoiler of forbiddenSpoilers) {
      expect(source).not.toContain(spoiler);
    }
  });
});
