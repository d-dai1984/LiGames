import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filterMiniGamesByCategory,
  getPlayableMiniGames,
  MINI_GAME_CATEGORIES,
} from '../apps/registry';
import {
  CREATOR_PROFILE,
  getCreatorSocialLinks,
} from '../config/creatorProfile';
import { isDebugModeEnabled } from '../config/debugMode';

const XIAOHONGSHU_URL =
  'https://www.xiaohongshu.com/user/profile/55b036655894462e7a5802e1?xsec_token=ABwU9pf6fhmQ3R5qFEuF6pAZStasN9gWiN4YBFk0mn1QE=&xsec_source=pc_user';
const WEIBO_URL = 'https://weibo.com/u/1598402474';

describe('Cockpit debug mode query gate', () => {
  it('disables debug mode by default and for non-debug query params', () => {
    expect(isDebugModeEnabled('')).toBe(false);
    expect(isDebugModeEnabled('?')).toBe(false);
    expect(isDebugModeEnabled('?role=phone&room=ABCD')).toBe(false);
    expect(isDebugModeEnabled('?debug=0')).toBe(false);
    expect(isDebugModeEnabled('?debug=false')).toBe(false);
  });

  it('enables debug mode only when debug=1 or debug=true is explicitly passed', () => {
    expect(isDebugModeEnabled('?debug=1')).toBe(true);
    expect(isDebugModeEnabled('?debug=true')).toBe(true);
    expect(isDebugModeEnabled('?foo=1&debug=TRUE')).toBe(true);
  });
});

describe('Game Hub mini-game collection registry', () => {
  it('collects all 8 playable mini-games with tank-battle and angry-lizi pinned first and excludes hub/diagnostic tools', () => {
    const games = getPlayableMiniGames();
    const ids = games.map((g) => g.id);

    expect(ids).toEqual([
      'tank-battle',
      'angry-lizi',
      'decibel-zoo',
      'voice-jump',
      'gesture-christmas-tree',
      'galaxy-particles',
      'midnight-billiards',
      'skywhale',
    ]);
    expect(ids).not.toContain('game-hub');
    expect(ids).not.toContain('mic-verifier');
    expect(ids).not.toContain('hardware-stage');
  });

  it('configures exact external URLs for the 6 web games and native built-in launch for decibel-zoo & voice-jump', () => {
    const games = getPlayableMiniGames();
    const byId = new Map(games.map((game) => [game.id, game]));

    expect(byId.get('tank-battle')?.collectionMeta.external).toEqual({
      url: 'https://tank.divis.vip',
      launchMode: 'new-tab',
    });
    expect(byId.get('decibel-zoo')?.collectionMeta.external).toBeUndefined();
    expect(byId.get('voice-jump')?.collectionMeta.external).toBeUndefined();
    expect(byId.get('angry-lizi')?.collectionMeta.external).toEqual({
      url: 'https://lizi.sparkstation.cn',
      launchMode: 'new-tab',
    });
    expect(byId.get('gesture-christmas-tree')?.collectionMeta.external).toEqual(
      {
        url: 'https://jys-ai.cn/christmas',
        launchMode: 'new-tab',
      },
    );
    expect(byId.get('galaxy-particles')?.collectionMeta.external).toEqual({
      url: 'https://zwxll.github.io/galaxy-christmas-tree',
      launchMode: 'iframe',
    });
    expect(byId.get('midnight-billiards')?.collectionMeta.external).toEqual({
      url: 'https://dafeilaoshi666.github.io/midnight-billiards/',
      launchMode: 'iframe',
    });
    expect(byId.get('skywhale')?.collectionMeta.external).toEqual({
      url: 'https://dafeilaoshi666.github.io/skywhale/',
      launchMode: 'iframe',
    });
  });

  it('provides clean player-facing metadata without engineering or debug jargon', () => {
    const games = getPlayableMiniGames();
    const forbiddenJargon = /诊断|实验室|压测|自适应就绪|6K|V2/i;

    expect(games).toHaveLength(8);

    for (const game of games) {
      const meta = game.collectionMeta;
      expect(meta).toBeDefined();
      expect(meta.tagline.trim().length).toBeGreaterThan(0);
      expect(meta.summary.trim().length).toBeGreaterThan(0);
      expect(meta.categories.length).toBeGreaterThan(0);
      expect(meta.highlights.length).toBeGreaterThan(0);
      expect(meta.playersLabel.trim().length).toBeGreaterThan(0);
      expect(meta.controlLabel.trim().length).toBeGreaterThan(0);
      expect(meta.ctaLabel.trim().length).toBeGreaterThan(0);
      expect(meta.coverId.trim().length).toBeGreaterThan(0);
      expect(meta.accentTone.trim().length).toBeGreaterThan(0);
      expect(meta.posterTone.trim().length).toBeGreaterThan(0);
      expect(meta.posterTitle.trim().length).toBeGreaterThan(0);
      expect(meta.posterSubtitle.trim().length).toBeGreaterThan(0);
      expect(meta.badgeLabel.trim().length).toBeGreaterThan(0);
      expect(meta.screenshotUrl).toMatch(/^\.\/covers\/[a-z0-9-]+\.jpg$/);

      const diskPath = path.resolve(
        process.cwd(),
        'public',
        meta.screenshotUrl.replace(/^\.\//, ''),
      );
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(5000);

      const playerCopy = [
        game.title,
        game.description,
        meta.tagline,
        meta.summary,
        meta.playersLabel,
        meta.controlLabel,
        meta.ctaLabel,
        meta.posterTitle,
        meta.posterSubtitle,
        meta.badgeLabel,
        ...meta.highlights,
      ].join(' ');
      expect(playerCopy).not.toMatch(forbiddenJargon);
    }

    const posterTones = games.map((g) => g.collectionMeta.posterTone);
    expect(new Set(posterTones).size).toBe(games.length);
  });

  it('filters playable mini-games accurately across all 5 categories', () => {
    const games = getPlayableMiniGames();

    expect(MINI_GAME_CATEGORIES.map((c) => c.id)).toEqual([
      'all',
      'sensory',
      'arcade',
      'visual',
      'party',
    ]);
    expect(filterMiniGamesByCategory(games, 'all').map((g) => g.id)).toEqual([
      'tank-battle',
      'angry-lizi',
      'decibel-zoo',
      'voice-jump',
      'gesture-christmas-tree',
      'galaxy-particles',
      'midnight-billiards',
      'skywhale',
    ]);
    expect(
      filterMiniGamesByCategory(games, 'sensory').map((g) => g.id),
    ).toEqual([
      'decibel-zoo',
      'voice-jump',
      'gesture-christmas-tree',
      'galaxy-particles',
    ]);
    expect(filterMiniGamesByCategory(games, 'arcade').map((g) => g.id)).toEqual(
      ['tank-battle', 'angry-lizi', 'voice-jump', 'midnight-billiards', 'skywhale'],
    );
    expect(filterMiniGamesByCategory(games, 'visual').map((g) => g.id)).toEqual(
      ['gesture-christmas-tree', 'galaxy-particles', 'skywhale'],
    );
    expect(filterMiniGamesByCategory(games, 'party').map((g) => g.id)).toEqual([
      'tank-battle',
      'decibel-zoo',
      'voice-jump',
      'gesture-christmas-tree',
      'midnight-billiards',
    ]);
  });
});

describe('Creator profile and social media links', () => {
  it('exposes Xiaohongshu creator profile bio, avatar, and exact social links', () => {
    const links = getCreatorSocialLinks();

    expect(CREATOR_PROFILE.displayName).toBe('呆呆阿呆');
    expect(CREATOR_PROFILE.accountMeta).toContain('d_dai1984');
    expect(CREATOR_PROFILE.bioLines).toEqual([
      '家庭摄影 / 汽车摄影 / 风光摄影 / 手机摄影',
      '熟练使用PS但不会画画的设计师',
      '喜欢各种数码设备和奇奇怪怪东西的大龄男青年',
      '有两个娃，一男一女，有两部车，都是绿牌',
      '理想汽车野生摄影师',
    ]);
    expect(CREATOR_PROFILE.bio).toContain('理想汽车野生摄影师');
    expect(CREATOR_PROFILE.avatarUrl).toBe('./covers/creator-avatar.jpg');

    const avatarDiskPath = path.resolve(
      process.cwd(),
      'public',
      CREATOR_PROFILE.avatarUrl.replace(/^\.\//, ''),
    );
    expect(fs.existsSync(avatarDiskPath)).toBe(true);
    expect(fs.statSync(avatarDiskPath).size).toBeGreaterThan(2000);

    expect(links.map((item) => item.id)).toEqual(['xiaohongshu', 'weibo']);

    const xhs = links.find((item) => item.id === 'xiaohongshu');
    const weibo = links.find((item) => item.id === 'weibo');

    expect(xhs?.url).toBe(XIAOHONGSHU_URL);
    expect(weibo?.url).toBe(WEIBO_URL);

    for (const item of links) {
      expect(item.platform.trim().length).toBeGreaterThan(0);
      expect(item.description.trim().length).toBeGreaterThan(0);
      expect(item.accentColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(item.url.startsWith('https://')).toBe(true);
    }
  });
});
