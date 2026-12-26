import { beforeEach, describe, expect, it } from 'vitest';
import {
  mapApiGameToManifest,
  useGameCatalogStore,
} from '../store/useGameCatalogStore';

describe('useGameCatalogStore', () => {
  beforeEach(() => {
    useGameCatalogStore.getState().resetForTests();
  });

  it('starts hydrated with the 8 static built-in games before API fetch completes', () => {
    const state = useGameCatalogStore.getState();
    expect(state.getGames()).toHaveLength(8);
    expect(state.getGames()[0].id).toBe('tank-battle');
    expect(state.getGames()[1].id).toBe('angry-lizi');
    expect(state.apiStatus).toBe('unknown');
  });

  it('hydrates dynamic games and hero slots from GET /api/games and resolves dynamic external games', async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          heroSlot1Id: 'neon-blocks',
          heroSlot2Id: 'decibel-zoo',
          games: [
            {
              id: 'neon-blocks',
              kind: 'external',
              title: '霓虹方块',
              shortTitle: '🎮 霓虹方块',
              description: '快节奏方块消除',
              tagline: '快节奏方块消除',
              heroSubhead: '炫彩连消挑战',
              heroDescription: '挑战极速连击高分',
              summary: '快节奏方块消除小游戏',
              categories: ['arcade'],
              highlights: ['极速连击'],
              playersLabel: '单人闯关',
              controlLabel: '触屏 / 键盘',
              ctaLabel: '开始游戏',
              accentTone: 'sky',
              posterTone: 'cyan',
              posterTitle: '霓虹方块',
              posterSubtitle: '点击开玩',
              badgeLabel: '新游',
              screenshotUrl: '',
              externalUrl: 'https://neon.example.com/',
              launchMode: 'iframe',
              status: 'published',
              heroSlot: 1,
              sortOrder: 1,
            },
            {
              id: 'decibel-zoo',
              kind: 'builtin',
              title: '分贝疯狂动物园（定制）',
              shortTitle: '🦒 分贝动物园',
              description: '声控派对',
              tagline: '声控派对',
              summary: '声控派对',
              categories: ['sensory', 'party'],
              highlights: ['开麦即玩'],
              playersLabel: '1–4 人同乐',
              controlLabel: '声控 + 触屏',
              ctaLabel: '开始游戏',
              accentTone: 'sky',
              posterTone: 'emerald',
              posterTitle: '分贝动物园',
              posterSubtitle: '声控解压互动',
              badgeLabel: '1-4人',
              screenshotUrl: './covers/decibel-zoo.jpg',
              externalUrl: null,
              launchMode: null,
              status: 'published',
              heroSlot: 2,
              sortOrder: 2,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    await useGameCatalogStore.getState().loadCatalog(mockFetch as typeof fetch);
    const state = useGameCatalogStore.getState();

    expect(state.apiStatus).toBe('live');
    expect(state.getGames()).toHaveLength(2);
    expect(state.heroSlot1Id).toBe('neon-blocks');
    expect(state.heroSlot2Id).toBe('decibel-zoo');

    const resolvedExternal = state.resolveGameById('neon-blocks');
    expect(resolvedExternal?.collectionMeta.external).toEqual({
      url: 'https://neon.example.com/',
      launchMode: 'iframe',
    });

    const resolvedBuiltin = state.resolveGameById('decibel-zoo');
    expect(resolvedBuiltin?.title).toBe('分贝疯狂动物园（定制）');
    expect(resolvedBuiltin?.collectionMeta.external).toBeUndefined();
  });

  it('falls back to static-only mode without losing the 8 static games when /api/games returns 404', async () => {
    const mock404 = async () => new Response('Not Found', { status: 404 });
    await useGameCatalogStore.getState().loadCatalog(mock404 as typeof fetch);

    const state = useGameCatalogStore.getState();
    expect(state.apiStatus).toBe('static-only');
    expect(state.getGames()).toHaveLength(8);
  });

  it('mapApiGameToManifest preserves empty screenshotUrl for gradient poster fallback', () => {
    const manifest = mapApiGameToManifest({
      id: 'no-cover-game',
      kind: 'external',
      title: '无图测试游戏',
      shortTitle: '🎮 无图测试',
      description: '测试',
      tagline: '测试',
      summary: '测试',
      categories: ['arcade'],
      highlights: [],
      playersLabel: '单人',
      controlLabel: '触屏',
      ctaLabel: '新窗口打开 ↗',
      accentTone: 'orange',
      posterTone: 'indigo',
      posterTitle: '无图测试',
      posterSubtitle: '外链畅玩 ↗',
      badgeLabel: '新游',
      screenshotUrl: '',
      heroImageUrl: './covers/hero-custom.jpg',
      externalUrl: 'https://nocover.example.com/',
      launchMode: 'new-tab',
    });
    expect(manifest.collectionMeta.screenshotUrl).toBe('');
    expect(manifest.collectionMeta.heroImageUrl).toBe('./covers/hero-custom.jpg');
    expect(manifest.collectionMeta.external?.launchMode).toBe('new-tab');
  });
});
