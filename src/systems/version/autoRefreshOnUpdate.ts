import { microphoneEngine } from '../audio/MicrophoneEngine';

const RELOADED_BUILD_STORAGE_KEY = 'li-reloaded-build';
const VISIBILITY_CHECK_THROTTLE_MS = 20_000;

export type StripVersionWindow = Pick<Window, 'location' | 'history'>;
export type RefreshWindow = Pick<Window, 'location' | 'sessionStorage'>;

export interface CheckAndRefreshOptions {
  currentBuildId?: string;
  allowInDev?: boolean;
  fetchImpl?: typeof fetch;
  win?: RefreshWindow;
  nowMs?: number;
}

/**
 * Removes legacy `?v=...` query parameters in-place while preserving all other
 * query parameters (`role`, `room`, etc.) and hash fragments.
 */
export function stripLegacyVersionParam(
  win?: StripVersionWindow,
): string | null {
  const targetWin =
    win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!targetWin) {
    return null;
  }

  try {
    const url = new URL(targetWin.location.href);
    if (!url.searchParams.has('v')) {
      return null;
    }
    url.searchParams.delete('v');
    const cleanUrl = url.toString();
    targetWin.history.replaceState(null, '', cleanUrl);
    return cleanUrl;
  } catch {
    return null;
  }
}

/**
 * Fetches `./version.json` bypassing browser HTTP caches; if a newer buildId is live,
 * forces a cache-revalidating prefetch of the bare page URL (bypassing GitHub Pages
 * `max-age=600`) and reloads once per buildId.
 */
export async function checkAndRefreshIfOutdated(
  options: CheckAndRefreshOptions = {},
): Promise<boolean> {
  const hasExplicitBuildId = typeof options.currentBuildId === 'string';
  if (!options.allowInDev && !hasExplicitBuildId && import.meta.env.DEV) {
    return false;
  }

  const currentBuildId =
    options.currentBuildId ??
    (typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '');
  if (!currentBuildId) {
    return false;
  }

  const targetWin =
    options.win ?? (typeof window !== 'undefined' ? window : undefined);
  const fetchFn =
    options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!targetWin || !fetchFn) {
    return false;
  }

  try {
    const stamp = options.nowMs ?? Date.now();
    const res = await fetchFn(`./version.json?_=${stamp}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return false;
    }

    const data = (await res.json()) as { buildId?: unknown } | null;
    const remoteBuildId =
      data && typeof data.buildId === 'string' ? data.buildId.trim() : '';

    if (!remoteBuildId || remoteBuildId === currentBuildId) {
      return false;
    }

    // Loop guard: attempt reload at most once per remote buildId in this session
    try {
      if (
        targetWin.sessionStorage.getItem(RELOADED_BUILD_STORAGE_KEY) ===
        remoteBuildId
      ) {
        return false;
      }
      targetWin.sessionStorage.setItem(
        RELOADED_BUILD_STORAGE_KEY,
        remoteBuildId,
      );
    } catch {
      // Ignore restricted storage environments and proceed with reload
    }

    // Prime browser cache with fresh HTML before calling reload()
    const bareUrl = `${targetWin.location.origin}${targetWin.location.pathname}`;
    await fetchFn(bareUrl, {
      cache: 'reload',
      credentials: 'same-origin',
    }).catch(() => undefined);

    if (targetWin.location.search) {
      await fetchFn(targetWin.location.href, {
        cache: 'reload',
        credentials: 'same-origin',
      }).catch(() => undefined);
    }

    targetWin.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips any legacy `?v=` param immediately, checks for updates on boot, and
 * re-checks when returning to the tab (throttled >= 20s, never interrupting an active mic).
 */
export function initVersionAutoRefresh(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  stripLegacyVersionParam();
  void checkAndRefreshIfOutdated();

  if (typeof document === 'undefined') {
    return () => {};
  }

  let lastCheckAt = Date.now();
  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') {
      return;
    }
    const now = Date.now();
    if (now - lastCheckAt < VISIBILITY_CHECK_THROTTLE_MS) {
      return;
    }
    if (microphoneEngine.getStatus() === 'active') {
      return;
    }
    lastCheckAt = now;
    void checkAndRefreshIfOutdated();
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  return () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
