import { create } from 'zustand';
import type {
  CockpitAppId,
  MiniGameAccentTone,
  MiniGameCategoryId,
  MiniGamePosterTone,
  PlayableMiniGameManifest,
} from '../foundation/types';
import { ExternalGameStage } from '../apps/external-game/ExternalGameStage';
import { getCockpitApp, getPlayableMiniGames } from '../apps/registry';

export type CatalogApiStatus = 'unknown' | 'live' | 'static-only';

export interface ApiGameRecord {
  id: string;
  kind: 'builtin' | 'external';
  title: string;
  shortTitle: string;
  description: string;
  tagline: string;
  heroSubhead?: string | null;
  heroDescription?: string | null;
  summary: string;
  categories: string[];
  highlights: string[];
  playersLabel: string;
  controlLabel: string;
  ctaLabel: string;
  accentTone: string;
  posterTone: string;
  posterTitle: string;
  posterSubtitle: string;
  badgeLabel: string;
  screenshotUrl: string;
  heroImageUrl?: string;
  externalUrl?: string | null;
  launchMode?: 'iframe' | 'new-tab' | null;
  status?: 'published' | 'hidden';
  heroSlot?: number;
  sortOrder?: number;
}

const VALID_CATEGORIES = new Set<Exclude<MiniGameCategoryId, 'all'>>([
  'sensory',
  'arcade',
  'visual',
  'party',
]);
const VALID_ACCENT_TONES = new Set<MiniGameAccentTone>([
  'sky',
  'orange',
  'yellow',
  'green',
  'blue',
]);
const VALID_POSTER_TONES = new Set<MiniGamePosterTone>([
  'indigo',
  'emerald',
  'purple',
  'amber',
  'teal',
  'sapphire',
  'crimson',
  'cyan',
]);

export function mapApiGameToManifest(
  record: ApiGameRecord,
): PlayableMiniGameManifest {
  const builtinApp =
    record.kind === 'builtin' ? getCockpitApp(record.id) : null;
  const isRealBuiltin =
    builtinApp !== null && builtinApp.id === record.id && record.kind === 'builtin';

  const categories = record.categories.filter((c): c is Exclude<MiniGameCategoryId, 'all'> =>
    VALID_CATEGORIES.has(c as Exclude<MiniGameCategoryId, 'all'>),
  );
  const accentTone = VALID_ACCENT_TONES.has(record.accentTone as MiniGameAccentTone)
    ? (record.accentTone as MiniGameAccentTone)
    : 'sky';
  const posterTone = VALID_POSTER_TONES.has(record.posterTone as MiniGamePosterTone)
    ? (record.posterTone as MiniGamePosterTone)
    : 'indigo';

  const external =
    !isRealBuiltin && record.externalUrl
      ? {
          url: record.externalUrl,
          launchMode:
            record.launchMode === 'iframe' ? ('iframe' as const) : ('new-tab' as const),
        }
      : undefined;

  return {
    id: record.id,
    title: record.title,
    shortTitle: record.shortTitle || `🎮 ${record.posterTitle || record.title}`,
    kind: 'game',
    description: record.description || record.tagline || record.title,
    usesStageMultiTouch: isRealBuiltin ? builtinApp.usesStageMultiTouch : false,
    collectionMeta: {
      tagline: record.tagline || record.description || record.title,
      heroSubhead: record.heroSubhead ?? undefined,
      heroDescription: record.heroDescription ?? undefined,
      summary: record.summary || record.description || record.tagline || record.title,
      categories: categories.length > 0 ? categories : ['arcade'],
      highlights: Array.isArray(record.highlights) ? record.highlights : [],
      playersLabel: record.playersLabel || '单人 / 同乐',
      controlLabel: record.controlLabel || '触屏 / 键鼠',
      ctaLabel:
        record.ctaLabel ||
        (external?.launchMode === 'new-tab' ? '新窗口打开 ↗' : '开始游戏'),
      coverId: record.id,
      accentTone,
      posterTone,
      posterTitle: record.posterTitle || record.title,
      posterSubtitle:
        record.posterSubtitle ||
        (external?.launchMode === 'new-tab' ? '外链畅玩 ↗' : '点击开玩'),
      badgeLabel: record.badgeLabel || '新游',
      screenshotUrl: record.screenshotUrl || '',
      heroImageUrl: record.heroImageUrl || undefined,
      external,
    },
    Component: isRealBuiltin ? builtinApp.Component : ExternalGameStage,
  };
}

export interface GameCatalogState {
  remoteGames: PlayableMiniGameManifest[] | null;
  heroSlot1Id: string | null;
  heroSlot2Id: string | null;
  apiStatus: CatalogApiStatus;
  loading: boolean;
  getGames: () => PlayableMiniGameManifest[];
  loadCatalog: (fetchImpl?: typeof fetch) => Promise<void>;
  resolveGameById: (id: CockpitAppId) => PlayableMiniGameManifest | undefined;
  resetForTests: () => void;
}

export const useGameCatalogStore = create<GameCatalogState>((set, get) => ({
  remoteGames: null,
  heroSlot1Id: null,
  heroSlot2Id: null,
  apiStatus: 'unknown',
  loading: false,

  getGames: () => get().remoteGames ?? getPlayableMiniGames(),

  loadCatalog: async (fetchImpl = globalThis.fetch) => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const res = await fetchImpl('/api/games', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) {
        set({ apiStatus: 'static-only', loading: false });
        return;
      }
      const data = (await res.json()) as {
        games?: ApiGameRecord[];
        heroSlot1Id?: string | null;
        heroSlot2Id?: string | null;
      };
      if (!data || !Array.isArray(data.games)) {
        set({ apiStatus: 'static-only', loading: false });
        return;
      }
      const mapped = data.games.map(mapApiGameToManifest);
      set({
        remoteGames: mapped,
        heroSlot1Id: data.heroSlot1Id ?? mapped[0]?.id ?? null,
        heroSlot2Id: data.heroSlot2Id ?? mapped[1]?.id ?? null,
        apiStatus: 'live',
        loading: false,
      });
    } catch {
      set({ apiStatus: 'static-only', loading: false });
    }
  },

  resolveGameById: (id) => get().getGames().find((g) => g.id === id),

  resetForTests: () =>
    set({
      remoteGames: null,
      heroSlot1Id: null,
      heroSlot2Id: null,
      apiStatus: 'unknown',
      loading: false,
    }),
}));
