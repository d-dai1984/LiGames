import { describe, expect, it, vi } from 'vitest';
import {
  checkAndRefreshIfOutdated,
  stripLegacyVersionParam,
  type RefreshWindow,
  type StripVersionWindow,
} from '../systems/version/autoRefreshOnUpdate';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function createMockStripWindow(href: string) {
  const replaceState = vi.fn();
  const win: StripVersionWindow = {
    location: new URL(href) as unknown as Location,
    history: { replaceState } as unknown as History,
  };
  return { win, replaceState };
}

function createMockRefreshWindow(href: string) {
  const parsed = new URL(href);
  const reload = vi.fn();
  const sessionStorage = createMemoryStorage();
  const win: RefreshWindow = {
    location: {
      href: parsed.href,
      origin: parsed.origin,
      pathname: parsed.pathname,
      search: parsed.search,
      reload,
    } as unknown as Location,
    sessionStorage,
  };
  return { win, reload, sessionStorage };
}

describe('stripLegacyVersionParam', () => {
  it('strips ?v=7 from the bare root URL', () => {
    const { win, replaceState } = createMockStripWindow(
      'https://d-dai1984.github.io/LiGames/?v=7',
    );
    const cleaned = stripLegacyVersionParam(win);
    expect(cleaned).toBe('https://d-dai1984.github.io/LiGames/');
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      '',
      'https://d-dai1984.github.io/LiGames/',
    );
  });

  it('preserves role, room, and hash while stripping only v', () => {
    const { win, replaceState } = createMockStripWindow(
      'https://d-dai1984.github.io/LiGames/?role=phone&room=ABC123&v=7#top',
    );
    const cleaned = stripLegacyVersionParam(win);
    expect(cleaned).toBe(
      'https://d-dai1984.github.io/LiGames/?role=phone&room=ABC123#top',
    );
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      null,
      '',
      'https://d-dai1984.github.io/LiGames/?role=phone&room=ABC123#top',
    );
  });

  it('returns null and does not call replaceState when no v param exists', () => {
    const { win, replaceState } = createMockStripWindow(
      'https://d-dai1984.github.io/LiGames/?role=phone&room=ABC123',
    );
    const cleaned = stripLegacyVersionParam(win);
    expect(cleaned).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('checkAndRefreshIfOutdated', () => {
  it('does not reload when remote buildId matches currentBuildId', async () => {
    const { win, reload } = createMockRefreshWindow(
      'https://d-dai1984.github.io/LiGames/',
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ buildId: 'build-100' }),
    });

    const refreshed = await checkAndRefreshIfOutdated({
      currentBuildId: 'build-100',
      allowInDev: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
      win,
      nowMs: 1700000000000,
    });

    expect(refreshed).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('./version.json?_=1700000000000', {
      cache: 'no-store',
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it('prefetches bare URL with cache:reload, reloads once, and blocks repeated reload loops via sessionStorage', async () => {
    const { win, reload, sessionStorage } = createMockRefreshWindow(
      'https://d-dai1984.github.io/LiGames/',
    );
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ buildId: 'build-200' }),
    });

    const first = await checkAndRefreshIfOutdated({
      currentBuildId: 'build-100',
      allowInDev: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
      win,
      nowMs: 1700000000001,
    });

    expect(first).toBe(true);
    expect(sessionStorage.getItem('li-reloaded-build')).toBe('build-200');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      './version.json?_=1700000000001',
      { cache: 'no-store' },
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://d-dai1984.github.io/LiGames/',
      { cache: 'reload', credentials: 'same-origin' },
    );
    expect(reload).toHaveBeenCalledTimes(1);

    // Second call with the same mismatched buildId must be blocked by the sessionStorage loop guard
    const second = await checkAndRefreshIfOutdated({
      currentBuildId: 'build-100',
      allowInDev: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
      win,
      nowMs: 1700000000002,
    });

    expect(second).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
